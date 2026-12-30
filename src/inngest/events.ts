import { pantallaSchema } from "@/features/proyectos/pantalla";
import { turnoSchema } from "@/features/proyectos/entrevista";
import { eventType } from "inngest";
import { z } from "zod";
import { FUENTES } from "@/features/biblioteca/domain/fuentes";
import { LINEAS_INVERSION } from "@/features/catalogos/lineas-inversion";
import { eleccionModeloSchema } from "@/features/conversaciones/schemas";

/** Se pide una evaluación de completitud del expediente. */
export const evaluacionSolicitada = eventType("evaluacion/solicitada", {
  schema: z.object({
    evaluacionId: z.uuid(),
    proyectoId: z.uuid(),
  }),
});

/** El equipo detuvo la evaluación en curso, o se dio por vencida. */
export const evaluacionCancelada = eventType("evaluacion/cancelada", {
  schema: z.object({ evaluacionId: z.uuid() }),
});

/** Un humano aprobó o rechazó el resultado de una evaluación. */
export const evaluacionRevisada = eventType("evaluacion/revisada", {
  schema: z.object({
    evaluacionId: z.uuid(),
    aprobada: z.boolean(),
    comentario: z.string().nullable(),
    revisorId: z.uuid(),
  }),
});

/** Se registró un documento en el expediente, o una versión nueva de uno: hay que extraer su texto. */
export const documentoRegistrado = eventType("documento/registrado", {
  schema: z.object({
    versionId: z.uuid(),
  }),
});

/** Hay un proyecto sin nombre corto: Hugo propone el de todos los que falten. */
export const nombreCortoSolicitado = eventType("proyecto/nombre-corto-solicitado", {
  schema: z.object({ proyectoId: z.uuid() }),
});

export const evidenciaSolicitada = eventType("documento/evidencia-solicitada", {
  schema: z.object({ versionId: z.uuid() }),
});

export const clasificacionSolicitada = eventType("documento/clasificacion-solicitada", {
  schema: z.object({ versionId: z.uuid() }),
});

/** Hay que copiar al expediente lo que cambió en la carpeta de Google Drive vinculada al proyecto. */
export const carpetaDriveSincronizacion = eventType("drive/sincronizacion-solicitada", {
  schema: z.object({
    proyectoId: z.uuid(),
    /** La pidió el sistema y no una persona: no repite las descargas que fallaron hace poco. */
    automatica: z.boolean().optional(),
  }),
});

/** Se subió un archivo a la biblioteca desde la app: hay que extraer su texto y ubicarlo con Hugo. */
export const documentoBibliotecaRegistrado = eventType("biblioteca/documento-registrado", {
  schema: z.object({
    documentoId: z.uuid(),
    nota: z.string().trim().max(600).optional(),
    /** Se subió dentro de una carpeta: su categoría y subcarpeta no se cambian. */
    carpetaElegida: z.boolean().optional(),
  }),
});

/** Conservamos el nombre del evento para las sincronizaciones en cola de la ART. */
export const bibliotecaSincronizacion = eventType("biblioteca/art-sincronizacion-solicitada", {
  schema: z.object({
    fuente: z.enum(FUENTES),
  }),
});

/** Se pide a Hugo que lea un proyecto de ejemplo de la biblioteca y proponga criterios para su línea. */
export const criteriosSolicitados = eventType("criterios/solicitados", {
  schema: z.object({
    propuestaId: z.uuid(),
    linea: z.enum(LINEAS_INVERSION),
  }),
});

/** Un administrador detuvo la lectura de un proyecto de ejemplo, o se dio por perdida. */
export const criteriosCancelados = eventType("criterios/cancelados", {
  schema: z.object({ propuestaId: z.uuid() }),
});

/** Se pide al agente de ideación que proponga (o ajuste) la idea de un proyecto en ideación. */
export const ideacionSolicitada = eventType("ideacion/solicitada", {
  schema: z.object({
    /** La ideación fallida o vencida que se reintenta. Solo un reintento recupera avances. */
    reintentoDe: z.uuid().optional(),
    ideacionId: z.uuid(),
    proyectoId: z.uuid(),
    ...eleccionModeloSchema.shape,
  }),
});

/** Llegó una idea escrita en Claude. El perfil ya quedó en la fila: falta que lo revise el validador. */
export const ideacionEntregada = eventType("ideacion/entregada", {
  schema: z.object({ ideacionId: z.uuid(), proyectoId: z.uuid() }),
});

/** El equipo respondió las preguntas de Hugo: la ideación sigue. Las respuestas ya quedaron en la fila. */
export const ideacionRespondida = eventType("ideacion/respondida", {
  schema: z.object({
    ideacionId: z.uuid(),
    ...eleccionModeloSchema.shape,
  }),
});

/** El equipo le escribió a Hugo sobre una idea ya propuesta: Hugo responde o lanza un ajuste. */
export const ideacionMensaje = eventType("ideacion/mensaje", {
  schema: z.object({
    /** Null si el equipo pregunta antes de que haya una idea. */
    ideacionId: z.uuid().nullable(),
    proyectoId: z.uuid(),
    /** El hilo donde se escribió el mensaje: Hugo contesta ahí. */
    hiloId: z.uuid(),
    mensajeId: z.uuid(),
    ...eleccionModeloSchema.shape,
    /** Lo que la persona tenía abierto en el escritorio al escribir. */
    pantalla: pantallaSchema.optional(),
  }),
});

/** El equipo le escribió a Hugo en un hilo del proyecto, con la etapa en que estaba. */
export const faseMensaje = eventType("fase/mensaje", {
  schema: z.object({
    proyectoId: z.uuid(),
    fase: z.enum(["ideacion", "estructuracion", "formulacion"]),
    /** El hilo donde se escribió el mensaje: Hugo contesta ahí. */
    hiloId: z.uuid(),
    mensajeId: z.uuid(),
    ...eleccionModeloSchema.shape,
    /** Lo que la persona tenía abierto en el escritorio al escribir. */
    pantalla: pantallaSchema.optional(),
  }),
});

/** El equipo detuvo la ideación en curso antes de que terminara. */
export const ideacionCancelada = eventType("ideacion/cancelada", {
  schema: z.object({
    ideacionId: z.uuid(),
  }),
});

/** Se pide al agente formulador que redacte (o ajuste) el documento técnico de un proyecto en formulación. */
export const formulacionSolicitada = eventType("formulacion/solicitada", {
  schema: z.object({
    formulacionId: z.uuid(),
    proyectoId: z.uuid(),
  }),
});

/** El equipo detuvo la redacción del documento técnico. */
export const formulacionCancelada = eventType("formulacion/cancelada", {
  schema: z.object({ formulacionId: z.uuid() }),
});

/**
 * Hugo cambió en su sitio un capítulo del documento técnico, el equipo deshizo el cambio o cambiaron
 * los datos que el documento muestra: hay que volver a validarlo y a armar el PDF.
 */
export const formulacionEditada = eventType("formulacion/editada", {
  schema: z.object({
    formulacionId: z.uuid(),
  }),
});

/**
 * Cambió el modelo MGA o el presupuesto de un proyecto (el equipo, Hugo o un armado). Si el documento
 * técnico en revisión los muestra distinto, se vuelve a validar y a armar (`actualizar-documento`).
 */
export const datosProyectoCambiados = eventType("proyecto/datos-cambiados", {
  schema: z.object({
    proyectoId: z.uuid(),
  }),
});

/** Se pide a Hugo que llene los formatos del expediente que le tocan a un proyecto en la etapa en que va. */
export const formatosSolicitados = eventType("formatos/solicitados", {
  schema: z.object({
    proyectoId: z.uuid(),
    /** Idea recién aprobada. Sin ella (el proyecto avanzó de etapa) se usa la última aprobada y solo se llena lo que falta. */
    ideacionId: z.uuid().optional(),
    /** Si viene, solo se llena ese formato sin tocar los demás. */
    formato: z.string().optional(),
  }),
});

/** El equipo detuvo el llenado de los formatos del proyecto. */
export const formatosCancelados = eventType("formatos/cancelados", {
  schema: z.object({ proyectoId: z.uuid() }),
});

/**
 * Se pide a Hugo el paquete de certificados de un proyecto. Con `planificar`
 * primero prepara el paquete (anexo y documentos propuestos) y después redacta
 * todo lo que quedó en cola. Sin él, redacta solo los documentos `ids`.
 */
export const certificadosSolicitados = eventType("certificados/solicitados", {
  schema: z.object({
    proyectoId: z.uuid(),
    planificar: z.boolean(),
    ids: z.array(z.uuid()),
  }),
});

/** El equipo detuvo a Hugo mientras preparaba el paquete o redactaba los certificados del proyecto. */
export const certificadosCancelados = eventType("certificados/cancelados", {
  schema: z.object({ proyectoId: z.uuid() }),
});

export const revisionCertificadosSolicitada = eventType("certificados/revision-solicitada", {
  schema: z.object({ proyectoId: z.uuid() }),
});

/** Hugo redacta los documentos de un tipo del paquete: lee una vez y escribe cada uno. */
export const certificadosTipoSolicitado = eventType("certificados/tipo-solicitado", {
  schema: z.object({
    proyectoId: z.uuid(),
    tipo: z.string(),
    ids: z.array(z.uuid()).min(1),
  }),
});

/** Se pide a Hugo que arme (o vuelva a armar) el presupuesto de un proyecto en Estructuración. */
export const presupuestoSolicitado = eventType("presupuesto/solicitado", {
  schema: z.object({
    proyectoId: z.uuid(),
    /** Cuándo se pidió (`armandoDesde`): distingue esta corrida de otra del mismo proyecto. Los eventos anteriores no la traen. */
    corrida: z.iso.datetime().optional(),
  }),
});

/** El equipo detuvo a Hugo mientras armaba el presupuesto. */
export const presupuestoCancelado = eventType("presupuesto/cancelado", {
  schema: z.object({ proyectoId: z.uuid(), corrida: z.iso.datetime() }),
});

/** El proveedor de IA rechazó una llamada porque la cuenta no tiene saldo. */
export const iaSinSaldo = eventType("ia/sin-saldo", {
  schema: z.object({ origen: z.string() }),
});

export const turnoGuardado = eventType("hilos/turno-guardado", {
  schema: z.object({ proyectoId: z.uuid(), hiloId: z.uuid(), mensajeId: z.uuid() }),
});

export const entrevistaSolicitada = eventType("proyecto/entrevista", {
  schema: turnoSchema.extend({ usuarioId: z.uuid() }),
});
