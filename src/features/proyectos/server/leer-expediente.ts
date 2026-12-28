import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { Output, streamText } from "ai";
import { z } from "zod";
import { extraerTexto } from "@/lib/documentos/extraer-texto";
import { modelo, muestreoDeterminista, opcionesAnthropic } from "@/lib/ai/models";
import { recortarTexto } from "@/lib/documentos/recortar-texto";
import { FASES, FASES_PROYECTO } from "@/features/catalogos/fases";
import { archivosParaLectura, camposTerminados, CAMPOS_LECTURA, normalizarCampo, type CampoLectura, type EventoLectura } from "../lectura-expediente";
import { archivosDeCarpeta, archivosSubidos } from "./archivos-borrador";
import { ErrorDrive } from "@/features/expediente/server/google-drive";
import { enParalelo } from "@/lib/en-paralelo";
import { LINEAS_INVERSION, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { TIPOLOGIAS, TIPOLOGIAS_IDS } from "@/features/catalogos/tipologias";
import { TIPOS, TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";

/** Caracteres de expediente que se mandan en total. Los datos del formulario están en las primeras páginas. */
const MAX_CARACTERES = 120_000;
/** Lo mínimo que se lee de cada documento aunque sean muchos. */
const MIN_CARACTERES_POR_DOCUMENTO = 6_000;
/** Archivos que se descargan y extraen a la vez. */
const DESCARGAS_SIMULTANEAS = 4;

const FUENTE = z
  .string()
  .nullable()
  .describe("Documento y página o sección de donde sale, p. ej. 'Ficha MGA, pág. 2'. Null si el valor es null.");

const conFuente = <T extends z.ZodType>(valor: T, descripcion: string) =>
  z.object({ valor: valor.nullable().describe(descripcion), fuente: FUENTE });

/** El orden de las claves es el de `CAMPOS_LECTURA`: así se sabe cuándo termina cada campo. */
const lecturaSchema = z.object({
  nombre: conFuente(z.string(), "Nombre del proyecto tal como aparece (en la MGA suele empezar por un verbo: Construcción, Dotación, Mejoramiento...)."),
  bpin: conFuente(z.string(), "Código BPIN del Banco de Proyectos, solo dígitos: son 13 o 14 y empieza por el año. El ID MGA es más corto y no va aquí."),
  descripcion: conFuente(
    z.string(),
    "Resumen de 2 a 4 frases: qué se hace, dónde, para quién y qué problema atiende. Redáctalo con lo que dicen los documentos.",
  ),
  departamento: conFuente(z.string(), "Departamento de Colombia donde se ejecuta. Si son varios, el primero que nombra el proyecto."),
  municipios: conFuente(z.array(z.string()), "Municipios de ese departamento donde se ejecuta. Null si es todo el departamento o no se dice."),
  entidad: conFuente(
    z.string(),
    "Entidad beneficiaria en ese departamento: gobernación, alcaldía o institución que recibe el proyecto. Escríbela como 'Gobernación de <departamento>' o 'Alcaldía de <municipio>' si es una de ellas. Null si solo aparece una entidad nacional.",
  ),
  otrosTerritorios: conFuente(
    z.array(z.object({
      departamento: z.string(),
      municipios: z.array(z.string()).describe("Municipios de este departamento. Vacío si no se dicen."),
      entidad: z.string().nullable().describe("Entidad beneficiaria en este departamento. Null si no se dice."),
    })),
    "Los demás departamentos donde se ejecuta, si son varios. Null si es uno solo.",
  ),
  contribuyente: conFuente(z.string(), "Empresa contribuyente que financia el proyecto con su impuesto de renta."),
  modalidad: conFuente(z.enum(MODALIDADES), "Modalidad de Obras por Impuestos."),
  opcion: conFuente(z.enum(OPCIONES), "Opción de vinculación."),
  fase: conFuente(z.enum(FASES), "Fase en que se presenta."),
  lineaInversion: conFuente(z.enum(LINEAS_INVERSION), "Línea de inversión."),
  tipoIntervencion: conFuente(z.enum(TIPOS), "Tipo de intervención."),
  tipologia: conFuente(z.enum(TIPOLOGIAS_IDS), "Tipología del Anexo 1, de la línea elegida. Null si la línea no tiene tipologías en la lista."),
  dudas: z.array(z.string()).describe("Hasta tres contradicciones entre documentos, con los valores y fuentes respectivos. Si hay contradicción deja ese campo en null. Si coinciden, devuelve una lista vacía. Tener varios departamentos o varias beneficiarias no es una contradicción."),
});

type Lectura = z.infer<typeof lecturaSchema>;

const lista = <T extends string>(valores: readonly T[], texto: (v: T) => string) => valores.map((v) => `- ${v}: ${texto(v)}`).join("\n");

export const catalogosLectura = `Modalidades:
${lista(MODALIDADES, (m) => `${MODALIDADES_PROYECTO[m].nombre}. ${MODALIDADES_PROYECTO[m].descripcion}`)}

Opciones de vinculación:
${lista(OPCIONES, (o) => `${OPCIONES_VINCULACION[o].nombre}. ${OPCIONES_VINCULACION[o].descripcion}`)}

Fases:
${lista(FASES, (f) => `${FASES_PROYECTO[f].nombre}. ${FASES_PROYECTO[f].descripcion}`)}

Líneas de inversión:
${lista(LINEAS_INVERSION, (l) => NOMBRES_LINEA_INVERSION[l])}

Tipos de intervención:
${lista(TIPOS, (t) => `${TIPOS_INTERVENCION[t].nombre}. ${TIPOS_INTERVENCION[t].descripcion}`)}

Tipologías del Anexo 1 (cada una es de una línea):
${lista(TIPOLOGIAS_IDS, (t) => `${NOMBRES_LINEA_INVERSION[TIPOLOGIAS[t].linea]}. ${TIPOLOGIAS[t].nombre}: ${TIPOLOGIAS[t].descripcion}`)}`;

const INSTRUCCIONES = `Eres Hugo, el asistente de Aliados Oxi (firma que estructura proyectos de Obras por Impuestos en Colombia bajo la MGA).

Vas a leer el expediente de un proyecto nuevo (ficha MGA, documento técnico, cartas, presupuestos, estudios) para llenar el formulario con que se registra en la aplicación. Una persona revisa después lo que llenes.

${catalogosLectura}

Reglas:
- Usa solo lo que dicen los documentos. Si un dato no aparece, deja valor y fuente en null. Es mejor un campo vacío que uno inventado.
- Nombre, BPIN, departamento, municipios, entidades y contribuyente deben aparecer escritos en el expediente.
- Si el proyecto se ejecuta en varios departamentos, el primero va en departamento, municipios y entidad, y cada uno de los demás en otrosTerritorios con sus propios municipios y su propia entidad. No mezcles en municipios los de otro departamento.
- Entidad es quien recibe el proyecto en cada departamento: la gobernación, la alcaldía o una institución, como un colegio. No es la entidad nacional que lo presenta, revisa o aprueba (ART, ministerios, DNP), aunque una ficha la traiga como "Entidad". Si en un mismo departamento hay varias beneficiarias y ninguna las reúne, sepáralas con coma.
- Línea de inversión, tipo de intervención y tipología puedes deducirlos del objeto del proyecto (qué se construye o se entrega). La tipología debe ser de la línea que elegiste.
- Modalidad, opción y fase: llénalos solo si el expediente los menciona o hay una señal clara (p. ej. un convenio con la ART indica convenio, una fiducia indica fiducia, estudios y diseños de detalle indican factibilidad). Si dudas, null.
- Fuente: nombre corto del documento y la página (los PDF traen marcas [Página N]). Una sola fuente por campo.
- Escribe en español de Colombia. No uses rayas largas, semirrayas, punto y coma ni interpunto: usa puntos y comas.`;

type TextoLeido = { nombre: string; texto: string };

/** Reparte el presupuesto de caracteres entre los documentos, con un mínimo para cada uno. */
function armarPrompt(textos: TextoLeido[]): string {
  const porDocumento = Math.max(Math.floor(MAX_CARACTERES / textos.length), MIN_CARACTERES_POR_DOCUMENTO);
  const cuerpo = textos.map((t) => `<documento nombre="${t.nombre}">\n${recortarTexto(t.texto, porDocumento)}\n</documento>`).join("\n\n");
  return `Expediente del proyecto (${textos.length} documentos):\n\n${cuerpo}\n\nLlena el formulario con lo que encuentres.`;
}

type ArchivoParaLeer = { storagePath: string; nombre: string; mimeType: string };

/**
 * Lee los archivos de un borrador (subidos y/o desde una carpeta de Google Drive)
 * y entrega por `emitir` el avance y cada campo apenas el modelo lo termina, ya
 * normalizado. De expedientes grandes lee solo los documentos clave
 * (`archivosParaLectura`). Los archivos sin texto (escaneos, imágenes) se avisan
 * y se saltan. No lanza: los fallos salen como evento `error`.
 */
export async function leerExpediente({
  archivos,
  carpetaDriveId,
  usuarioId,
  emitir,
  signal,
}: {
  archivos: ArchivoParaLeer[];
  carpetaDriveId?: string;
  usuarioId: string;
  emitir: (evento: EventoLectura) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const fuentes = archivosSubidos(archivos);

  if (carpetaDriveId) {
    try {
      fuentes.push(...(await archivosDeCarpeta(carpetaDriveId, { reciente: true })));
    } catch (err) {
      if (err instanceof ErrorDrive && err.sinAcceso) {
        emitir({ tipo: "error", mensaje: "La cuenta del gestor ya no tiene acceso a la carpeta de Drive. Vuelve a compartirla." });
        return;
      }
      console.error("leer-expediente: no se pudo listar la carpeta de Drive:", err);
      emitir({ tipo: "error", mensaje: "No se pudo leer la carpeta de Google Drive. Intenta de nuevo." });
      return;
    }
  }

  const elegidos = archivosParaLectura(fuentes);
  if (elegidos.length === 0) {
    emitir({ tipo: "error", mensaje: "Hugo solo lee documentos con texto. Sube la ficha MGA o el documento técnico." });
    return;
  }
  let iniciados = 0;
  const extraidos = await enParalelo(elegidos, DESCARGAS_SIMULTANEAS, async (archivo): Promise<TextoLeido | null> => {
    if (signal?.aborted) return null;
    emitir({ tipo: "leyendo", archivo: archivo.nombre, indice: ++iniciados, total: elegidos.length });
    try {
      const contenido = await archivo.descargar();
      const { texto } = await extraerTexto({ nombre: archivo.nombre, mimeType: archivo.mimeType, contenido });
      if (texto?.trim()) return { nombre: archivo.nombre, texto };
      emitir({ tipo: "sin-texto", archivo: archivo.nombre });
    } catch (err) {
      console.error(`leer-expediente: no se pudo leer ${archivo.nombre}:`, err);
      emitir({ tipo: "sin-texto", archivo: archivo.nombre });
    }
    return null;
  });
  if (signal?.aborted) return;
  // En el orden de prioridad: lo primero del prompt es lo más útil.
  const textos = extraidos.filter((t) => t !== null);
  if (textos.length === 0) {
    emitir({ tipo: "error", mensaje: "Hugo no encontró texto en estos archivos. Si son escaneos, llena el formulario a mano." });
    return;
  }

  emitir({ tipo: "analizando" });
  const entregados = new Set<CampoLectura>();
  let departamento: string | null = null;
  const entregar = (campo: CampoLectura, entrada: Partial<Lectura[CampoLectura]> | undefined) => {
    entregados.add(campo);
    const valor = normalizarCampo(campo, entrada?.valor, { departamento });
    if (campo === "departamento") departamento = typeof valor === "string" ? valor : null;
    if (valor === null) return;
    const fuente = typeof entrada?.fuente === "string" && entrada.fuente.trim() ? entrada.fuente.trim().slice(0, 160) : null;
    emitir({ tipo: "campo", campo, valor, fuente });
  };

  await propagateAttributes({ traceName: "leer-expediente-nuevo-proyecto", userId: usuarioId, tags: ["proyectos", "lector"] }, async () => {
    let fallo: unknown = null;
    const resultado = streamText({
      model: await modelo("lector"),
      instructions: INSTRUCCIONES,
      prompt: armarPrompt(textos),
      output: Output.object({ schema: lecturaSchema }),
      maxOutputTokens: 3_000,
      abortSignal: signal,
      ...muestreoDeterminista(),
      providerOptions: opcionesAnthropic({ effort: "low" }),
      telemetry: { functionId: "leer-expediente-nuevo-proyecto" },
      onError: ({ error }) => {
        fallo = error;
      },
    });
    try {
      for await (const parcial of resultado.partialOutputStream) {
        const actual = parcial as Partial<Lectura>;
        for (const campo of camposTerminados(actual, entregados)) entregar(campo, actual[campo]);
      }
      const final = await resultado.output;
      for (const campo of CAMPOS_LECTURA) if (!entregados.has(campo)) entregar(campo, final[campo]);
      emitir({ tipo: "fin", dudas: final.dudas.slice(0, 3).map((d) => d.slice(0, 500)) });
    } catch (err) {
      if (signal?.aborted) return;
      console.error("leer-expediente: el modelo no terminó:", fallo ?? err);
      emitir({
        tipo: "error",
        mensaje:
          entregados.size > 0
            ? "Hugo no alcanzó a leer todo. Revisa lo que llenó y completa el resto a mano."
            : "Hugo no pudo leer el expediente. Intenta de nuevo o llena el formulario a mano.",
      });
    }
  });
}
