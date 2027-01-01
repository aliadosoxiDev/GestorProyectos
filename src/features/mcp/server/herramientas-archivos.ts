import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { expedienteConMetadatos, type DocumentoExpediente } from "@/db/expediente";
import { faseDelProyecto } from "@/features/agentes/domain/fases";
import { INICIO_NOTA_EXTERNA } from "@/features/agentes/domain/nota-externa";
import { archivoHugo, archivoMencionado, carpetaGenerados, enlaceDocumento, nombreVisible, notaPropuesto, notaRevision, rutaFuente, type ArchivoHugo } from "@/features/conversaciones/documentos";
import type { CotejoHoja, LibroAbierto } from "@/features/conversaciones/domain/cotejar-filas";
import { PREFIJO_CHAT_CLAUDE, tituloDeHilo } from "@/features/conversaciones/hilos";
import { documentosDelTurno } from "@/features/conversaciones/server/generar-documento";
import { hojasDeLibro } from "@/features/expediente/server/lector-libros";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { ideacionEnProceso, sinIdeaPropuesta } from "@/features/ideacion/domain/estados";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { claveNombre } from "@/lib/documentos/imagenes";
import type { Hoja } from "@/lib/libros";
import { descargarDocumento, listarCarpeta, subirArchivo } from "@/lib/storage";
import { guardarNota } from "../data/guardar-nota";
import { archivoDelEnlace } from "./archivos-hugo";
import { correr, DESAPARECIO, deProyecto, esquemaDe, type HerramientaMcp } from "./herramienta-mcp";

const MAX_BYTES_LIBRO_COTEJO = 20 * 1024 * 1024;
const MAX_LIBROS_COTEJO = 5;
const EXTENSION_EXCEL = /\.(xlsx|xlsm|xls)$/i;

const DONDE_ARCHIVOS =
  "En el proyecto, en el selector de chats de Hugo y en verArchivosDeHugo. Cada enlace de descarga pide sesión en la app.";

const cotejoHojaSchema = z.object({
  hoja: z.string(),
  documento: z.string(),
  hojaFuente: z.string(),
  filasComparadas: z.number().int().min(1),
  columnasComparadas: z.array(z.string()).default([]),
  columnasSinComparar: z.array(z.string()).default([]),
  columnasDiscrepantes: z.array(z.object({ columna: z.string(), ejemplos: z.array(z.string()) })).default([]),
});

const manifiestoMcpSchema = z.object({
  tipo: z.enum(["documento", "edicion", "excel"]),
  accion: z.string(),
  titulo: z.string(),
  archivos: z.array(archivoHugo).min(1),
  formatos: z.array(z.string()).optional(),
  formatosFaltantes: z.array(z.string()).optional(),
  propuesto: z.array(z.string()).optional(),
  paginas: z.number().int().optional(),
  cambios: z.array(z.string()).optional(),
  sinCambios: z.array(z.string()).optional(),
  cuentas: z.unknown().optional(),
  notaCuentas: z.string().optional(),
  revision: z.array(z.string()).optional(),
  cotejo: z.enum(["completo", "parcial", "sin_cotejar"]).optional(),
  cotejadas: z.array(cotejoHojaSchema).optional(),
  sinCotejar: z.array(z.string()).optional(),
  columnasSinComparar: z.array(z.object({ hoja: z.string(), columnas: z.array(z.string()) })).optional(),
  librosSinUsar: z.array(z.string()).optional(),
  avisoCotejo: z.string().nullable().optional(),
  aviso: z.string().optional(),
  errorParcial: z.string().optional(),
});

type ManifiestoMcp = z.infer<typeof manifiestoMcpSchema>;

/** Serializa llamadas simultáneas idénticas en este proceso para dejar un solo archivo, una fuente y un chat. */
const enCurso = new Map<string, Promise<unknown>>();

async function conLlaveUnica<T>(llave: string, trabajo: () => Promise<T>): Promise<T> {
  const activa = enCurso.get(llave);
  if (activa) {
    await activa.catch(() => {});
  }
  const promesa = trabajo();
  enCurso.set(llave, promesa);
  try {
    return await promesa;
  } finally {
    if (enCurso.get(llave) === promesa) enCurso.delete(llave);
  }
}

/** UUID v5 determinista a partir de una clave: un reintento idéntico produce siempre el mismo nombre. */
export function uuidDeContenido(clave: unknown): string {
  const h = createHash("sha256").update(JSON.stringify(clave)).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Traduce mensajes de Hugo para que nunca nombren herramientas que no existen en MCP. */
export function traducirParaMcp(texto: string): string {
  if (/generarLatex|editarLatex/.test(texto)) {
    return "Ese PDF se generó con LaTeX libre en la app y no se puede editar desde Claude. Pide el cambio en el hilo de Hugo dentro de la app.";
  }
  if (/Lo hizo un script:|ejecutarCodigo/.test(texto)) {
    return "Ese archivo lo generó un script en la app y no se puede editar desde Claude. Pide el cambio en el hilo de Hugo dentro de la app.";
  }
  return texto.replace(/\bleerDocumentoGenerado\b/g, "leerArchivoDeHugo");
}

/**
 * Busca en Storage un archivo ya completado para ese UUID determinista y lee su
 * manifiesto desde la fuente `.json`. Un error al listar o leer se propaga: nunca
 * se trata un fallo de almacenamiento como carpeta vacía.
 */
async function leerManifiestoExistente(
  proyectoId: string,
  id: string,
  extensionesRequeridas: readonly string[],
): Promise<ManifiestoMcp | null> {
  const { archivos } = await listarCarpeta(carpetaGenerados(proyectoId));
  const prefijo = `${id}-`;
  const nombres = archivos.map((a) => a.ruta.split("/").at(-1) ?? "").filter((n) => n.startsWith(prefijo));
  const fuenteNombre = nombres.find((n) => n.endsWith(".json"));
  if (!fuenteNombre) return null;

  const encontrados = nombres.flatMap((n) => {
    const parsed = archivoHugo.safeParse({ carpeta: proyectoId, archivo: n });
    return parsed.success ? [parsed.data] : [];
  });
  if (encontrados.length === 0) return null;
  if (extensionesRequeridas.length > 0 && !extensionesRequeridas.every((ext) => encontrados.some((a) => a.archivo.endsWith(`.${ext}`)))) {
    return null;
  }

  const bytes = await descargarDocumento(`${carpetaGenerados(proyectoId)}/${fuenteNombre}`);
  const bruto = JSON.parse(new TextDecoder().decode(bytes)) as { mcp?: unknown };
  const parsed = manifiestoMcpSchema.safeParse(bruto.mcp);
  return parsed.success ? parsed.data : null;
}

/** Guarda el manifiesto dentro de la fuente `.json` del archivo. Falla si no queda persistido. */
async function guardarManifiestoEnFuente(archivo: ArchivoHugo, manifiesto: ManifiestoMcp): Promise<void> {
  const ruta = rutaFuente(archivo);
  const bytes = await descargarDocumento(ruta);
  const bruto = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  const actualizado = { ...bruto, mcp: manifiesto };
  await subirArchivo(ruta, new TextEncoder().encode(JSON.stringify(actualizado)), "application/json");
}

function enlazarRespuesta(archivos: readonly ArchivoHugo[], origen: string) {
  return archivos.map((a) => ({
    nombre: nombreVisible(a.archivo),
    archivo: `${a.carpeta}/${a.archivo}`,
    descarga: `${origen}/api/documentos-hugo/${a.carpeta}/${a.archivo}`,
  }));
}

/** Deja o actualiza el chat del proyecto desde el manifiesto, con id derivado del archivo (nunca del texto). */
async function registrarChatDesdeManifiesto({
  proyectoId,
  usuarioId,
  idArchivo,
  manifiesto,
  actualizarSiExiste = false,
}: {
  proyectoId: string;
  usuarioId: string;
  idArchivo: string;
  manifiesto: ManifiestoMcp;
  actualizarSiExiste?: boolean;
}) {
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) return null;
  const fase = faseDelProyecto(estado) ?? "ideacion";
  const ultima = fase === "ideacion" ? await obtenerUltimaIdeacion(proyectoId) : undefined;
  const ideacionId = ultima && !sinIdeaPropuesta(ultima) && !ideacionEnProceso(ultima.estado) ? ultima.id : null;

  const chat = tituloDeHilo(`${PREFIJO_CHAT_CLAUDE}${manifiesto.titulo}`);
  const equipo = `${manifiesto.accion} desde Claude: ${manifiesto.titulo}`;
  const cuerpo = [
    `${INICIO_NOTA_EXTERNA} Archivo generado en Claude. No reemplaza los entregables oficiales ni las plantillas de la ART.`,
    manifiesto.propuesto && manifiesto.propuesto.length > 0 && notaPropuesto(manifiesto.propuesto),
    manifiesto.revision && manifiesto.revision.length > 0 && notaRevision(manifiesto.revision),
    manifiesto.avisoCotejo && `**Cotejo:** ${manifiesto.avisoCotejo}`,
    enlaceDocumento({ archivos: [...manifiesto.archivos] }),
  ]
    .filter(Boolean)
    .join("\n\n");

  await guardarNota({ proyectoId, usuarioId, fase, ideacionId, chat, equipo, hugo: cuerpo, claveId: idArchivo, actualizarSiExiste });
  return chat;
}

/** Construye la respuesta MCP a partir del manifiesto (única fuente de verdad en entrega y reintentos). */
function respuestaDesdeManifiesto(manifiesto: ManifiestoMcp, { origen, chat, yaEstaba }: { origen: string; chat: string | null; yaEstaba: boolean }) {
  const avisoReintento = yaEstaba ? "Este archivo ya se había generado con el mismo contenido. No se creó una copia nueva." : null;
  const avisoFinal = [avisoReintento, manifiesto.aviso, manifiesto.avisoCotejo].filter(Boolean).join(" ") || undefined;
  return {
    archivos: enlazarRespuesta(manifiesto.archivos, origen),
    ...(yaEstaba && { yaEstaba: true }),
    ...(manifiesto.formatosFaltantes && manifiesto.formatosFaltantes.length > 0 && { formatosFaltantes: manifiesto.formatosFaltantes }),
    ...(manifiesto.propuesto && manifiesto.propuesto.length > 0 && { propuesto: manifiesto.propuesto }),
    ...(manifiesto.paginas !== undefined && { paginas: manifiesto.paginas }),
    ...(manifiesto.cambios && { cambios: manifiesto.cambios }),
    ...(manifiesto.sinCambios && { sinCambios: manifiesto.sinCambios }),
    ...(manifiesto.cuentas !== undefined && { cuentas: manifiesto.cuentas }),
    ...(manifiesto.notaCuentas && { notaCuentas: manifiesto.notaCuentas }),
    ...(manifiesto.revision && manifiesto.revision.length > 0 && { revision: manifiesto.revision }),
    ...(manifiesto.cotejo && { cotejo: manifiesto.cotejo }),
    ...(manifiesto.cotejadas && manifiesto.cotejadas.length > 0 && { cotejadas: manifiesto.cotejadas }),
    ...(manifiesto.sinCotejar && manifiesto.sinCotejar.length > 0 && { sinCotejar: manifiesto.sinCotejar }),
    ...(manifiesto.columnasSinComparar && manifiesto.columnasSinComparar.length > 0 && { columnasSinComparar: manifiesto.columnasSinComparar }),
    ...(manifiesto.librosSinUsar && manifiesto.librosSinUsar.length > 0 && { librosSinUsar: manifiesto.librosSinUsar }),
    ...(avisoFinal && { aviso: avisoFinal }),
    ...(manifiesto.errorParcial && { error: manifiesto.errorParcial }),
    chat,
    donde: DONDE_ARCHIVOS,
  };
}

const nombreBase = (nombre: string) => nombre.split("/").at(-1) ?? nombre;

/** Recorta una cita solo si lleva texto después de la extensión Excel (p. ej. `"Sedes, v2.xlsx, hoja 1"` -> `"Sedes, v2.xlsx"`). */
function recortarCitaExcel(fuente: string): string | null {
  const m = fuente.trim().match(/^(.*?\.(?:xlsx|xlsm|xls))(?:\b|[\s,;()"'«»]|$)/i);
  return m ? m[1].trim() : null;
}

type ResolucionMeta =
  | { error: string; candidatos: string[] }
  | {
      seleccionados: DocumentoExpediente[];
      noEncontrados: string[];
      duplicadosAbiertos: string[];
      truncados: boolean;
      hayExcelEnExpediente: boolean;
    };

/**
 * Resuelve los libros del expediente citados en `fuentes` solo con metadatos
 * (sin descargar aún): primero busca la cita completa, y solo si no coincide la
 * recorta hasta la extensión Excel. Con dos libros de igual nombre abre ambos y lo avisa.
 */
function resolverLibrosCitados(expediente: readonly DocumentoExpediente[], fuentes: readonly string[] = []): ResolucionMeta {
  const librosExpediente = expediente.filter((d) => EXTENSION_EXCEL.test(d.nombre));
  if (librosExpediente.length === 0) {
    return { seleccionados: [], noEncontrados: [], duplicadosAbiertos: [], truncados: false, hayExcelEnExpediente: false };
  }

  const buscarExacto = (candidato: string) => {
    const clave = claveNombre(candidato);
    if (!clave) return [];
    const completos = librosExpediente.filter((d) => claveNombre(d.nombre) === clave);
    if (completos.length > 0) return completos;
    return librosExpediente.filter((d) => claveNombre(nombreBase(d.nombre)) === clave);
  };

  const elegidos = new Map<string, DocumentoExpediente>();
  const noEncontrados: string[] = [];
  const duplicadosAbiertos: string[] = [];

  for (const f of fuentes) {
    const completa = f.trim();
    if (!completa) continue;
    let coincidencias = buscarExacto(completa);
    let buscado = completa;
    if (coincidencias.length === 0) {
      const recortada = recortarCitaExcel(completa);
      if (!recortada) continue;
      buscado = recortada;
      coincidencias = buscarExacto(recortada);
    }

    if (coincidencias.length === 0) {
      if (EXTENSION_EXCEL.test(buscado)) noEncontrados.push(buscado);
      continue;
    }

    const nombresDistintos = [...new Set(coincidencias.map((d) => d.nombre))];
    if (nombresDistintos.length > 1) {
      return {
        error: `La fuente «${buscado}» coincide con varios libros del expediente. Indica la ruta exacta como sale en verExpediente.`,
        candidatos: nombresDistintos,
      };
    }

    if (coincidencias.length > 1) {
      duplicadosAbiertos.push(`${coincidencias[0].nombre} (${coincidencias.length} copias)`);
    }
    for (const d of coincidencias) elegidos.set(d.id, d);
  }

  const todos = [...elegidos.values()];
  return {
    seleccionados: todos.slice(0, MAX_LIBROS_COTEJO),
    noEncontrados,
    duplicadosAbiertos,
    truncados: todos.length > MAX_LIBROS_COTEJO,
    hayExcelEnExpediente: true,
  };
}

type ResolucionDescargada = Exclude<ResolucionMeta, { error: string }> & {
  libros: LibroAbierto[];
  abiertos: string[];
  noAbiertos: string[];
};

async function descargarLibrosResueltos(meta: Exclude<ResolucionMeta, { error: string }>): Promise<ResolucionDescargada> {
  const libros: LibroAbierto[] = [];
  const abiertos: string[] = [];
  const noAbiertos: string[] = [];

  for (const doc of meta.seleccionados) {
    if (doc.tamanoBytes > MAX_BYTES_LIBRO_COTEJO) {
      libros.push({ documento: doc.nombre, hojas: () => [], omitidoPorTamano: true });
      continue;
    }
    const bytes = await descargarDocumento(doc.storagePath).catch(() => null);
    if (!bytes) {
      noAbiertos.push(doc.nombre);
      continue;
    }
    let cache: Hoja[] | null = null;
    libros.push({ documento: doc.nombre, hojas: () => (cache ??= hojasDeLibro(bytes)) });
    abiertos.push(doc.nombre);
  }

  return { ...meta, libros, abiertos, noAbiertos };
}

/**
 * Cobertura real del cotejo: «completo» solo si cada columna numérica escrita a
 * mano se comparó celda a celda y todos los libros citados se usaron. Todo lo
 * demás es «parcial» o «sin_cotejar», nombrando hojas, columnas y libros.
 */
function coberturaCotejo(
  hojasNombres: readonly string[],
  cotejadas: readonly CotejoHoja[],
  sinRevisar: readonly string[],
  resolucion: ResolucionDescargada,
): {
  cotejo: "completo" | "parcial" | "sin_cotejar";
  cotejadas: CotejoHoja[];
  sinCotejar: string[];
  columnasSinComparar: { hoja: string; columnas: string[] }[];
  librosSinUsar: string[];
  avisoCotejo: string | null;
} {
  const comparadas = new Set(cotejadas.map((c) => c.hoja));
  const sinCotejar = hojasNombres.filter((n) => !comparadas.has(n));
  const columnasSinComparar = cotejadas
    .filter((c) => c.columnasSinComparar.length > 0)
    .map((c) => ({ hoja: c.hoja, columnas: c.columnasSinComparar }));
  const usados = new Set(cotejadas.map((c) => c.documento));
  const librosSinUsar = [
    ...new Set([
      ...resolucion.abiertos.filter((n) => !usados.has(n)),
      ...resolucion.noEncontrados,
      ...resolucion.noAbiertos,
      ...sinRevisar,
    ]),
  ];

  const cotejo: "completo" | "parcial" | "sin_cotejar" =
    cotejadas.length === 0
      ? "sin_cotejar"
      : sinCotejar.length === 0 && columnasSinComparar.length === 0 && librosSinUsar.length === 0 && !resolucion.truncados
        ? "completo"
        : "parcial";

  const notas: string[] = [];
  if (resolucion.duplicadosAbiertos.length > 0) {
    notas.push(`Había libros con el mismo nombre y se abrieron todos: ${resolucion.duplicadosAbiertos.join(", ")}.`);
  }
  if (resolucion.noEncontrados.length > 0) {
    notas.push(`No se encontraron en el expediente: ${resolucion.noEncontrados.join(", ")}.`);
  }
  if (resolucion.noAbiertos.length > 0) {
    notas.push(`No se pudieron abrir para cotejar: ${resolucion.noAbiertos.join(", ")}.`);
  }
  if (sinRevisar.length > 0) {
    notas.push(`No se alcanzaron a revisar por tamaño o tiempo: ${sinRevisar.join(", ")}.`);
  }
  if (resolucion.truncados) {
    notas.push(`Solo se abrieron los primeros ${MAX_LIBROS_COTEJO} libros citados.`);
  }

  let avisoCotejo: string | null = null;
  if (cotejo === "sin_cotejar") {
    const motivo = !resolucion.hayExcelEnExpediente
      ? "el expediente no tiene libros de Excel."
      : resolucion.abiertos.length === 0
        ? notas.join(" ") || "no se indicaron libros de Excel del expediente con su nombre exacto en fuentes."
        : `ninguna hoja (${sinCotejar.join(", ")}) tuvo al menos dos filas emparejables con los libros abiertos (${resolucion.abiertos.join(", ")}).`;
    avisoCotejo = `Sin cotejar con los libros del expediente: ${motivo}`;
  } else if (cotejo === "parcial") {
    const partes = [
      sinCotejar.length > 0 && `Hojas sin cotejar: ${sinCotejar.join(", ")}.`,
      columnasSinComparar.length > 0 &&
        `Columnas sin comparar: ${columnasSinComparar.map((c) => `${c.hoja} (${c.columnas.join(", ")})`).join(", ")}.`,
      librosSinUsar.length > 0 && `Libros citados sin usar o sin revisar: ${librosSinUsar.join(", ")}.`,
      ...notas,
    ].filter(Boolean);
    avisoCotejo = `Cotejo parcial. ${partes.join(" ")}`;
  } else if (notas.length > 0) {
    avisoCotejo = notas.join(" ");
  }

  return { cotejo, cotejadas: [...cotejadas], sinCotejar, columnasSinComparar, librosSinUsar, avisoCotejo };
}

type ResultadoDoc = {
  archivos: ArchivoHugo[];
  propuesto?: string[];
  paginas?: number;
  cambios?: string[];
  sinCambios?: string[];
  aviso?: string;
  error?: string;
};

type ResultadoExcel = {
  archivos: ArchivoHugo[];
  cuentas?: unknown;
  notaCuentas?: string;
  aviso?: string;
  avisos?: string[];
  revision?: string[];
  cotejadas?: CotejoHoja[];
  sinRevisar?: string[];
  error?: string;
};

async function ejecutarGenerarDocumento(proyectoId: string, usuarioId: string, entrada: Record<string, unknown>, origen: string) {
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) return DESAPARECIO;

  const formatos = Array.isArray(entrada.formatos) && entrada.formatos.length > 0 ? [...new Set(entrada.formatos as string[])].sort() : ["docx", "pdf"];
  const id = uuidDeContenido(["mcp-doc", proyectoId, usuarioId, formatos, entrada]);
  const titulo = String(entrada.titulo ?? "Documento");

  return conLlaveUnica(`${proyectoId}:${id}`, async () => {
    const previo = await leerManifiestoExistente(proyectoId, id, formatos);
    if (previo) {
      const chat = await registrarChatDesdeManifiesto({ proyectoId, usuarioId, idArchivo: id, manifiesto: previo });
      return respuestaDesdeManifiesto(previo, { origen, chat, yaEstaba: true });
    }

    const originales = await expedienteConMetadatos(proyectoId);
    const turno = documentosDelTurno({ proyectoId }, { originales, idArchivo: () => id, exigirFuente: true });
    const r = (await correr(turno.generarDocumento, entrada)) as ResultadoDoc;
    if (r.archivos.length === 0) return { ...r, ...(r.error && { error: traducirParaMcp(r.error) }) };

    const formatosFaltantes = formatos.filter((f) => !r.archivos.some((a) => a.archivo.endsWith(`.${f}`)));
    const manifiesto: ManifiestoMcp = {
      tipo: "documento",
      accion: "Generé un documento",
      titulo,
      archivos: r.archivos,
      formatos,
      ...(formatosFaltantes.length > 0 && { formatosFaltantes }),
      ...(r.propuesto && r.propuesto.length > 0 && { propuesto: r.propuesto }),
      ...(r.paginas !== undefined && { paginas: r.paginas }),
      ...(r.aviso && { aviso: traducirParaMcp(r.aviso) }),
      ...(r.error && { errorParcial: traducirParaMcp(r.error) }),
    };
    await guardarManifiestoEnFuente(r.archivos[0], manifiesto);
    const chat = await registrarChatDesdeManifiesto({ proyectoId, usuarioId, idArchivo: id, manifiesto, actualizarSiExiste: true });
    return respuestaDesdeManifiesto(manifiesto, { origen, chat, yaEstaba: false });
  });
}

async function ejecutarEditarDocumento(proyectoId: string, usuarioId: string, entrada: Record<string, unknown>, origen: string) {
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) return DESAPARECIO;

  const mencion = String(entrada.archivo ?? "");
  const enlace = archivoDelEnlace(mencion);
  if (enlace && enlace.carpeta !== proyectoId) {
    return { error: "Ese archivo pertenece a otro proyecto o a un chat personal. Solo puedes editar archivos de este proyecto." };
  }
  const archivoCanonico = enlace?.archivo ?? archivoMencionado(mencion) ?? mencion;
  const formatos = Array.isArray(entrada.formatos) && entrada.formatos.length > 0 ? [...new Set(entrada.formatos as string[])].sort() : [];
  const id = uuidDeContenido(["mcp-edit", proyectoId, usuarioId, archivoCanonico, formatos, { ...entrada, archivo: archivoCanonico }]);

  return conLlaveUnica(`${proyectoId}:${id}`, async () => {
    const previo = await leerManifiestoExistente(proyectoId, id, formatos);
    if (previo) {
      const chat = await registrarChatDesdeManifiesto({ proyectoId, usuarioId, idArchivo: id, manifiesto: previo });
      return respuestaDesdeManifiesto(previo, { origen, chat, yaEstaba: true });
    }

    const originales = await expedienteConMetadatos(proyectoId);
    const turno = documentosDelTurno({ proyectoId }, { originales, idArchivo: () => id, exigirFuente: true });
    const r = (await correr(turno.editarDocumento, { ...entrada, archivo: archivoCanonico })) as ResultadoDoc;
    if (r.archivos.length === 0) return { ...r, ...(r.error && { error: traducirParaMcp(r.error) }) };

    const formatosFaltantes = formatos.filter((f) => !r.archivos.some((a) => a.archivo.endsWith(`.${f}`)));
    const titulo = String(entrada.titulo ?? nombreVisible(r.archivos[0].archivo).replace(/\.(pdf|docx)$/, ""));
    const manifiesto: ManifiestoMcp = {
      tipo: "edicion",
      accion: "Edité un documento",
      titulo,
      archivos: r.archivos,
      ...(formatos.length > 0 && { formatos }),
      ...(formatosFaltantes.length > 0 && { formatosFaltantes }),
      ...(r.propuesto && r.propuesto.length > 0 && { propuesto: r.propuesto }),
      ...(r.paginas !== undefined && { paginas: r.paginas }),
      ...(r.cambios && { cambios: r.cambios }),
      ...(r.sinCambios && { sinCambios: r.sinCambios }),
      ...(r.aviso && { aviso: traducirParaMcp(r.aviso) }),
      ...(r.error && { errorParcial: traducirParaMcp(r.error) }),
    };
    await guardarManifiestoEnFuente(r.archivos[0], manifiesto);
    const chat = await registrarChatDesdeManifiesto({ proyectoId, usuarioId, idArchivo: id, manifiesto, actualizarSiExiste: true });
    return respuestaDesdeManifiesto(manifiesto, { origen, chat, yaEstaba: false });
  });
}

async function ejecutarGenerarExcel(proyectoId: string, usuarioId: string, entrada: Record<string, unknown>, origen: string) {
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) return DESAPARECIO;

  const { aceptarAvisos, ...libroEntrada } = entrada;
  const aceptar = Boolean(aceptarAvisos);
  const titulo = String(libroEntrada.titulo ?? "Libro");

  // Resolver fuentes y sus versionId ANTES de buscar el manifiesto para no reutilizar un cotejo viejo.
  const originales = await expedienteConMetadatos(proyectoId);
  const fuentes = Array.isArray(libroEntrada.fuentes) ? (libroEntrada.fuentes as string[]) : [];
  const meta = resolverLibrosCitados(originales, fuentes);
  if ("error" in meta) return meta;

  const huellaFuentes = {
    hayExcelEnExpediente: meta.hayExcelEnExpediente,
    versiones: meta.seleccionados.map((d) => [d.id, d.versionId]).sort((a, b) => a[0].localeCompare(b[0])),
    noEncontrados: meta.noEncontrados,
  };
  const id = uuidDeContenido(["mcp-xlsx", proyectoId, usuarioId, huellaFuentes, libroEntrada]);

  return conLlaveUnica(`${proyectoId}:${id}`, async () => {
    const previo = await leerManifiestoExistente(proyectoId, id, ["xlsx"]);
    if (previo) {
      if (previo.revision && previo.revision.length > 0 && !aceptar) {
        return {
          archivos: [],
          avisos: previo.revision,
          ...(previo.cotejo && { cotejo: previo.cotejo }),
          ...(previo.cotejadas && previo.cotejadas.length > 0 && { cotejadas: previo.cotejadas }),
          ...(previo.sinCotejar && previo.sinCotejar.length > 0 && { sinCotejar: previo.sinCotejar }),
          ...(previo.columnasSinComparar && previo.columnasSinComparar.length > 0 && { columnasSinComparar: previo.columnasSinComparar }),
          ...(previo.librosSinUsar && previo.librosSinUsar.length > 0 && { librosSinUsar: previo.librosSinUsar }),
          ...(previo.avisoCotejo && { avisoCotejo: previo.avisoCotejo }),
          error: `${previo.revision.join(" ")} Corrígelo y vuelve a llamar la herramienta. Si la persona confirma que va así, repite con aceptarAvisos en true: quedará anotado como aviso visible para el equipo.`,
        };
      }
      const chat = await registrarChatDesdeManifiesto({ proyectoId, usuarioId, idArchivo: id, manifiesto: previo });
      return respuestaDesdeManifiesto(previo, { origen, chat, yaEstaba: true });
    }

    const resolucion = await descargarLibrosResueltos(meta);
    const turno = documentosDelTurno(
      { proyectoId },
      {
        originales,
        librosAbiertos: () => resolucion.libros,
        idArchivo: () => id,
        sinMemoriaExcel: true,
        aceptarAvisosExcel: aceptar,
        exigirFuente: true,
      },
    );
    const r = (await correr(turno.generarExcel, libroEntrada)) as ResultadoExcel;
    const hojasNombres = Array.isArray(libroEntrada.hojas) ? (libroEntrada.hojas as { nombre: string }[]).map((h) => h.nombre) : [];
    const cobertura = coberturaCotejo(hojasNombres, r.cotejadas ?? [], r.sinRevisar ?? [], resolucion);

    if (r.archivos.length === 0) {
      return {
        ...r,
        ...(r.error && { error: traducirParaMcp(r.error) }),
        cotejo: cobertura.cotejo,
        ...(cobertura.cotejadas.length > 0 && { cotejadas: cobertura.cotejadas }),
        ...(cobertura.sinCotejar.length > 0 && { sinCotejar: cobertura.sinCotejar }),
        ...(cobertura.columnasSinComparar.length > 0 && { columnasSinComparar: cobertura.columnasSinComparar }),
        ...(cobertura.librosSinUsar.length > 0 && { librosSinUsar: cobertura.librosSinUsar }),
        ...(cobertura.avisoCotejo && { avisoCotejo: cobertura.avisoCotejo }),
      };
    }

    const manifiesto: ManifiestoMcp = {
      tipo: "excel",
      accion: "Generé un Excel",
      titulo,
      archivos: r.archivos,
      ...(r.cuentas !== undefined && { cuentas: r.cuentas }),
      ...(r.notaCuentas && { notaCuentas: r.notaCuentas }),
      ...(r.revision && r.revision.length > 0 && { revision: r.revision }),
      cotejo: cobertura.cotejo,
      ...(cobertura.cotejadas.length > 0 && { cotejadas: cobertura.cotejadas }),
      ...(cobertura.sinCotejar.length > 0 && { sinCotejar: cobertura.sinCotejar }),
      ...(cobertura.columnasSinComparar.length > 0 && { columnasSinComparar: cobertura.columnasSinComparar }),
      ...(cobertura.librosSinUsar.length > 0 && { librosSinUsar: cobertura.librosSinUsar }),
      avisoCotejo: cobertura.avisoCotejo,
      ...(r.aviso && { aviso: traducirParaMcp(r.aviso) }),
    };
    await guardarManifiestoEnFuente(r.archivos[0], manifiesto);
    const chat = await registrarChatDesdeManifiesto({ proyectoId, usuarioId, idArchivo: id, manifiesto, actualizarSiExiste: true });
    return respuestaDesdeManifiesto(manifiesto, { origen, chat, yaEstaba: false });
  });
}

/**
 * Generación y edición de archivos cortos de proyecto desde Claude (Word, PDF
 * por secciones y Excel), reutilizando los controles y el diseño de Hugo.
 * Sin LaTeX libre ni ejecución de código.
 */
export function herramientasArchivosMcp(origen = ""): HerramientaMcp[] {
  const modelo = documentosDelTurno({ proyectoId: "00000000-0000-4000-8000-000000000000" });
  const esquemaExcel = esquemaDe(modelo.generarExcel).extend({
    aceptarAvisos: z
      .boolean()
      .optional()
      .describe("true solo si la llamada anterior devolvió avisos revisables y la persona confirmó entregar el Excel así. Los errores duros nunca se aceptan."),
  });

  return [
    deProyecto(
      {
        nombre: "generarDocumento",
        titulo: "Generar un documento en PDF o Word",
        descripcion:
          "Crea un documento ejecutivo del proyecto con membrete de Aliados Oxi en PDF por secciones, en Word (.docx) o en ambos. " +
          "Pasa los controles de salida externa, tildes y texto prohibido, queda en el proyecto con un chat que dice que lo hizo Claude y sale en verArchivosDeHugo. " +
          "Un reintento idéntico no crea otra copia. No reemplaza certificados oficiales ni plantillas de la ART.",
        escribe: true,
        idempotente: true,
        esquema: esquemaDe(modelo.generarDocumento),
      },
      (proyectoId, entrada, usuarioId) => ejecutarGenerarDocumento(proyectoId, usuarioId, entrada, origen),
    ),
    deProyecto(
      {
        nombre: "editarDocumento",
        titulo: "Editar un documento generado",
        descripcion:
          "Cambia un documento generado antes en el proyecto (por Hugo o por Claude) y entrega una versión nueva sin borrar la anterior: solo se envía lo que cambia. " +
          "Usa el `archivo` de verArchivosDeHugo o de un enlace /api/documentos-hugo/. Un reintento idéntico no crea otra copia.",
        escribe: true,
        idempotente: true,
        esquema: esquemaDe(modelo.editarDocumento),
      },
      (proyectoId, entrada, usuarioId) => ejecutarEditarDocumento(proyectoId, usuarioId, entrada, origen),
    ),
    deProyecto(
      {
        nombre: "generarExcel",
        titulo: "Generar un archivo de Excel",
        descripcion:
          "Crea un Excel (.xlsx) terminado del proyecto con fórmulas, formato de pesos, totales y validaciones de IVA, fórmulas vacías y salida externa. " +
          "Nombra en `fuentes` los libros de Excel del expediente con su nombre exacto para cotejar filas (en uno externo no se agrega hoja de fuentes, pero igual se coteja). " +
          "Si devuelve avisos revisables, corrígelos o repite con aceptarAvisos en true si la persona confirma. Queda en el proyecto con un chat que dice que lo hizo Claude.",
        escribe: true,
        idempotente: true,
        esquema: esquemaExcel,
      },
      (proyectoId, entrada, usuarioId) => ejecutarGenerarExcel(proyectoId, usuarioId, entrada, origen),
    ),
  ];
}
