import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { leerTramo } from "@/features/referencia/server/consulta-referencia";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { extraerTexto } from "@/lib/documentos/extraer-texto";
import { enParalelo } from "@/lib/en-paralelo";
import { normalizarNombre } from "@/features/expediente/domain/organizar-expediente";
import { encabezadosDe } from "@/features/expediente/domain/tablas";
import { archivosParaLectura } from "../lectura-expediente";
import type { FuenteBorrador } from "./archivos-borrador";
import { documentosQueContienen, herramientaBuscarEnExpediente, herramientaCalcularTablas, herramientaTablasExpediente } from "@/features/expediente/server/herramientas-expediente";
import { documentoPorNombre, type ExpedienteBuscable } from "@/features/expediente/server/leer-documento-expediente";

/** Nombres que van en el contexto. Los demás se encuentran con `buscarArchivos`. */
const MAX_LISTADOS = 300;
const MAX_ENCONTRADOS = 30;
/** Archivos que una llamada de tablas descarga y extrae. Los demás salen como pendientes. */
const MAX_DESCARGAS = 8;
const DESCARGAS_SIMULTANEAS = 4;
/** Un escaneo largo pasa por OCR: no puede agotar el tiempo del turno. */
const ESPERA_ARCHIVO_MS = 45_000;

type Documento = FuenteBorrador & { id: string; original: string };

/** Dos subidas pueden llamarse igual: cada una necesita un nombre propio para poder abrirla. */
function conNombreUnico(fuentes: readonly FuenteBorrador[]): Documento[] {
  const vistos = new Map<string, number>();
  return fuentes.map((f, i) => {
    const n = (vistos.get(f.nombre) ?? 0) + 1;
    vistos.set(f.nombre, n);
    return { ...f, id: String(i), original: f.nombre, nombre: n > 1 ? `${f.nombre} [${n}]` : f.nombre };
  });
}

/** La lista de archivos para el contexto de Hugo, con los que leyó por encima al recibirlos. */
export function inventarioBorrador(fuentes: readonly FuenteBorrador[]): string {
  const leidos = new Set<FuenteBorrador>(archivosParaLectura(fuentes));
  const documentos = conNombreUnico(fuentes);
  const lineas = documentos.slice(0, MAX_LISTADOS).map((d, i) => `- ${d.nombre}${leidos.has(fuentes[i]!) ? " (inicio leído)" : ""}`);
  const resto = documentos.length - lineas.length;
  return [
    `${documentos.length} archivos. De los marcados con "inicio leído" solo se leyó el comienzo para llenar la ficha. Los demás no se han abierto.`,
    ...lineas,
    ...(resto > 0 ? [`Y ${resto} archivos más que no caben en esta lista. Existen aunque no se vean aquí, y se encuentran con buscarArchivos.`] : []),
  ].join("\n");
}

/** El texto, o null si no se pudo leer o tardó demasiado. */
async function extraer(doc: Documento): Promise<string | null> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<null>((resolver) => {
    reloj = setTimeout(() => resolver(null), ESPERA_ARCHIVO_MS);
  });
  const lectura = (async () => {
    const { texto } = await extraerTexto({ nombre: doc.original, mimeType: doc.mimeType, contenido: await doc.descargar() });
    return texto?.trim() ? texto : null;
  })().catch((err) => {
    console.error(`entrevista-proyecto: no se pudo leer ${doc.nombre}:`, err);
    return null;
  });
  try {
    return await Promise.race([lectura, limite]);
  } finally {
    clearTimeout(reloj);
  }
}

const SIN_ARCHIVO = "Ese archivo no está en la lista. Búscalo con buscarArchivos por palabras del nombre.";
const SIN_LECTURA = "No se pudo leer el texto de este archivo. No supongas lo que dice.";

/**
 * Lo que Hugo puede consultar antes de que el proyecto exista: las mismas
 * herramientas de los hilos, sobre archivos sin texto guardado. Cada archivo
 * se descarga la primera vez que se pide y se reutiliza en el turno. Por eso
 * la búsqueda exige un documento: buscar en todos los descargaría todos.
 */
export function herramientasBorrador(fuentes: readonly FuenteBorrador[]) {
  const documentos = conNombreUnico(fuentes);
  const textos = new Map<string, Promise<string | null>>();
  const textoDe = (doc: Documento) => {
    let texto = textos.get(doc.id);
    if (!texto) textos.set(doc.id, (texto = extraer(doc)));
    return texto;
  };

  /** Los documentos pedidos, ya extraídos, como los esperan las herramientas del expediente. */
  async function expedienteDe(elegidos: readonly Documento[]): Promise<ExpedienteBuscable> {
    const leidos = await enParalelo(elegidos.slice(0, MAX_DESCARGAS), DESCARGAS_SIMULTANEAS, async (doc) => ({ doc, texto: await textoDe(doc) }));
    const porId = new Map(leidos.flatMap(({ doc, texto }) => (texto ? [[doc.id, texto] as const] : [])));
    const version = (doc: Documento, texto?: string) => ({
      versionId: doc.id, documento: doc.id, titulo: doc.nombre,
      huella: texto ? huellaTexto(texto) : null,
      // Los que no se descargaron no caben en ninguna llamada: la herramienta los nombra en pendientes.
      caracteres: texto?.length ?? Infinity,
    });
    return {
      buscables: [
        ...leidos.flatMap(({ doc, texto }) => (texto ? [version(doc, texto)] : [])),
        ...elegidos.slice(MAX_DESCARGAS).map((doc) => version(doc)),
      ],
      sinTexto: leidos.flatMap(({ doc, texto }) => (texto ? [] : [doc.nombre])),
      textos: async (versiones) => versiones.flatMap((v) => {
        const texto = porId.get(v.versionId);
        return texto ? [{ documento: v.documento, titulo: v.titulo, version: null, texto }] : [];
      }),
      leer: async (v, opciones) => {
        const texto = porId.get(v.versionId);
        return texto ? leerTramo(texto, opciones) : null;
      },
    };
  }

  const vacio: ExpedienteBuscable = { buscables: [], sinTexto: [], textos: async () => [], leer: async () => null };
  const tablas = herramientaTablasExpediente(vacio);
  const calculo = herramientaCalcularTablas(vacio);

  /** Abre un documento por su nombre, o explica por qué no se pudo. */
  async function abrir(nombre: string) {
    const elegido = documentoPorNombre(documentos, nombre);
    if ("candidatos" in elegido) {
      return elegido.candidatos.length
        ? { error: "Ese nombre coincide con varios archivos. Elige uno y pásalo completo.", candidatos: elegido.candidatos }
        : { error: SIN_ARCHIVO };
    }
    const texto = await textoDe(elegido.doc);
    return texto ? { doc: elegido.doc, texto } : { documento: elegido.doc.nombre, error: SIN_LECTURA };
  }

  return {
    buscarArchivos: tool({
      description: "Encuentra archivos por palabras de su nombre o de su carpeta, en cualquier orden. No mira el contenido.",
      inputSchema: z.object({ palabras: z.string().trim().min(2).max(200) }),
      execute: async ({ palabras }) => {
        const buscadas = normalizarNombre(palabras).split(" ").filter((p) => p.length > 1);
        const encontrados = documentos
          .map((d) => {
            const nombre = normalizarNombre(d.nombre);
            return { nombre: d.nombre, puntos: buscadas.filter((p) => nombre.includes(p)).length };
          })
          .filter((d) => d.puntos > 0)
          .sort((a, b) => b.puntos - a.puntos);
        return { archivos: encontrados.slice(0, MAX_ENCONTRADOS).map((d) => d.nombre), total: encontrados.length };
      },
    }),
    buscarEnExpediente: tool({
      description: "Busca palabras y conceptos dentro de un archivo y devuelve los fragmentos con su página y su posición.",
      inputSchema: z.object({ documento: z.string().describe("Nombre del archivo como sale en la lista."), consulta: z.string().trim().min(2).max(300) }),
      execute: async ({ documento, consulta }, opciones) => {
        const abierto = await abrir(documento);
        if ("error" in abierto) return abierto;
        const { id } = abierto.doc;
        return herramientaBuscarEnExpediente(await expedienteDe([abierto.doc])).execute!({ consulta, documento: id }, opciones);
      },
    }),
    leerDocumentoExpediente: tool({
      description: "Lee un archivo por su nombre, en tramos de unos 30.000 caracteres. Si trae siguiente, falta texto: continúa desde ahí. Para una hoja de cálculo larga usa las herramientas de tablas.",
      inputSchema: z.object({
        documento: z.string().describe("Nombre del archivo como sale en la lista."),
        desde: z.number().int().min(0).optional().describe("Posición desde la que sigue."),
        desdeTexto: z.string().optional().describe("Título o frase donde empezar a leer."),
      }),
      execute: async ({ documento, desde, desdeTexto }) => {
        const abierto = await abrir(documento);
        if ("error" in abierto) return abierto;
        return { documento: abierto.doc.nombre, ...leerTramo(abierto.texto, { desde, desdeTexto }) };
      },
    }),
    leerTablasExpediente: tool({
      description: `${tablas.description} En encabezadosDelArchivo van las primeras filas de las tablas de cada archivo, coincidan o no: mira ahí si el dato está en otra hoja antes de decir que no existe.`,
      inputSchema: tablas.inputSchema,
      execute: async (pedido, opciones) => {
        const expediente = await expedienteDe(documentosQueContienen(documentos, pedido.documentos));
        const resultado = await herramientaTablasExpediente(expediente).execute!(pedido, opciones);
        // "sedes" coincidía solo con la hoja de resumen, y Hugo concluía que el libro no tenía la columna de la otra hoja.
        const abiertos = await expediente.textos(expediente.buscables);
        const encabezadosDelArchivo = abiertos
          .map((t) => ({ documento: t.titulo, ...encabezadosDe(t.texto) }))
          .filter((t) => t.tablas > 1);
        return { ...resultado, ...(encabezadosDelArchivo.length && { encabezadosDelArchivo }) };
      },
    }),
    calcularTablasExpediente: tool({
      description: calculo.description,
      inputSchema: calculo.inputSchema,
      execute: async (pedido, opciones) =>
        herramientaCalcularTablas(await expedienteDe(documentosQueContienen(documentos, pedido.documentos))).execute!(pedido, opciones),
    }),
  };
}
