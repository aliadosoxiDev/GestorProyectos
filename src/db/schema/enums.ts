import { pgEnum } from "drizzle-orm/pg-core";

/** Línea de trabajo. Primera fase: Obras por Impuestos para la Reconstrucción. */
export const modalidad = pgEnum("modalidad", ["oxi_reconstruccion", "oxi_tradicional"]);

/**
 * Línea de inversión del proyecto, una de las 14 del Anexo 1 (requisitos
 * generales y específicos para la viabilidad). Define qué ministerio lo
 * revisa y qué requisitos sectoriales debe cumplir.
 */
export const lineaInversion = pgEnum("linea_inversion", [
  "agua_saneamiento",
  "energia",
  "salud",
  "educacion",
  "bienes_publicos_rurales",
  "cambio_climatico",
  "tic",
  "transporte",
  "cultura",
  "deporte",
  "seguridad_alimentaria",
  "negocios_verdes",
  "justicia",
  "turismo",
]);

/**
 * Qué construye o entrega el proyecto. Dentro de una misma línea cambia los
 * requisitos sectoriales: una obra pide POT, planos, suelos y licencia; una
 * dotación pide cotizaciones, fichas técnicas y la relación de sedes.
 */
export const tipoIntervencion = pgEnum("tipo_intervencion", ["obra", "dotacion", "obra_dotacion"]);

/**
 * Opción de vinculación del contribuyente (Manual Operativo). Cambia la carta,
 * la lista de verificación de la ART y, en la modalidad ordinaria, los
 * territorios y sectores elegibles.
 */
export const opcionVinculacion = pgEnum("opcion_vinculacion", ["fiducia", "convenio"]);

/**
 * Fase en que se presenta el proyecto. En prefactibilidad se aprueba el
 * presupuesto de estudios y diseños. En factibilidad, el proyecto estructurado.
 */
export const faseProyecto = pgEnum("fase_proyecto", ["prefactibilidad", "factibilidad"]);

/**
 * Entregable del expediente en que se verifica un requisito. Agrupa el
 * catálogo como el formulador arma la carpeta: la carta, la MGA con su
 * documento técnico, la matriz de riesgos, el presupuesto, los certificados...
 */
export const documentoRequisito = pgEnum("documento_requisito", [
  "carta",
  "contribuyente",
  "mga",
  "riesgos",
  "estudios",
  "presupuesto",
  "predio",
  "certificados",
  "sectoriales",
]);

/** Color con que se distingue el proyecto en el tablero y en la vista de carpetas. */
export const colorProyecto = pgEnum("color_proyecto", [
  "coral",
  "naranja",
  "ambar",
  "verde",
  "cielo",
  "indigo",
  "violeta",
  "rosa",
  "pizarra",
]);

/**
 * Estado del proyecto en su ciclo de vida. El tablero los agrupa por etapa
 * (ver `features/proyectos/domain/estados.ts`): ideación; estructuración (expediente,
 * evaluación del agente y revisión humana); formulación; y radicación.
 */
export const estadoProyecto = pgEnum("estado_proyecto", [
  "ideacion",
  "expediente",
  "en_evaluacion",
  "en_formulacion",
  "en_revision",
  "listo",
  "radicado",
  "aprobado",
  "rechazado",
]);

/** Si el proyecto lo idea Aliados Oxi o llega ya formulado por un tercero (gobernación, alcaldía...). */
export const origenProyecto = pgEnum("origen_proyecto", ["propio", "externo"]);

export const estadoEvaluacion = pgEnum("estado_evaluacion", [
  "pendiente",
  "en_curso",
  "esperando_revision",
  "aprobada",
  "rechazada",
  "fallida",
]);

/** Estados en los que el agente evaluador todavía trabaja. */
export const ESTADOS_EVALUACION_EN_PROCESO = ["pendiente", "en_curso"] as const satisfies readonly (typeof estadoEvaluacion.enumValues)[number][];

export const veredicto = pgEnum("veredicto", ["cumple", "parcial", "no_cumple", "no_aplica"]);

/**
 * Etapa desde la que se exige un requisito en un proyecto propio. Antes de
 * ella, lo que falta es pendiente y no incumplido: el proyecto todavía no
 * tiene lo que se está formulando (ver `features/evaluaciones/domain/exigencia.ts`).
 */
export const etapaRequisito = pgEnum("etapa_requisito", ["ideacion", "estructuracion", "formulacion", "radicacion"]);

/**
 * Cómo se verifica un requisito: lo lee el evaluador en el expediente, lo
 * produce el gestor (modelo MGA, presupuesto, documento técnico, formatos) o
 * es un soporte que firma otro y solo se puede pedir.
 */
/** Quién devolvió el proyecto con observaciones después de radicarlo. */
export const emisorObservacion = pgEnum("emisor_observacion", ["art", "ministerio", "otra"]);

export const verificacionRequisito = pgEnum("verificacion_requisito", ["expediente", "modelo", "tercero"]);

/**
 * Estado de una ideación: Hugo investiga, propone la idea, el validador la
 * revisa (y la devuelve al ideador si no pasa) y una persona la aprueba o
 * pide ajustes.
 */
export const estadoIdeacion = pgEnum("estado_ideacion", [
  "pendiente",
  "investigando",
  "esperando_respuestas",
  "ideando",
  "validando",
  "esperando_revision",
  "aprobada",
  "rechazada",
  "fallida",
]);

/**
 * De dónde sale una ideación: el equipo la pidió (la primera o una nueva desde
 * cero), pidió ajustes al revisar la anterior, o Hugo la lanzó desde el hilo
 * al entender un cambio concreto.
 */
export const origenIdeacion = pgEnum("origen_ideacion", ["equipo", "revision", "hilo"]);

/** Fase del proyecto a la que pertenece un hilo con el agente (ver `hilos`). */
export const faseHilo = pgEnum("fase_hilo", ["ideacion", "estructuracion", "formulacion"]);

/** Estados en que los agentes trabajan activamente (sin esperar respuesta del equipo). */
export const ESTADOS_IDEACION_TRABAJANDO = [
  "pendiente",
  "investigando",
  "ideando",
  "validando",
] as const satisfies readonly (typeof estadoIdeacion.enumValues)[number][];

/** Estados en que la ideación sigue abierta (trabajando o esperando respuestas). */
export const ESTADOS_IDEACION_ABIERTOS = [
  ...ESTADOS_IDEACION_TRABAJANDO,
  "esperando_respuestas",
] as const satisfies readonly (typeof estadoIdeacion.enumValues)[number][];

/**
 * Estado del llenado de un formato del expediente: Hugo lo diligencia con la
 * idea aprobada y lo deja en el expediente.
 */
export const estadoFormato = pgEnum("estado_formato", ["pendiente", "llenando", "listo", "fallido"]);

/**
 * Estado de un certificado de la entidad territorial que Hugo redacta con el
 * expediente del proyecto.
 */
export const estadoCertificado = pgEnum("estado_certificado", ["pendiente", "redactando", "listo", "fallido"]);

/**
 * Estado del presupuesto y el cronograma de un proyecto: Hugo los arma en
 * Estructuración y el equipo los corrige.
 */
export const estadoPresupuesto = pgEnum("estado_presupuesto", ["pendiente", "armando", "listo", "fallido"]);

/**
 * Por qué se tomó una foto del modelo MGA: al aprobar el documento técnico, al
 * declarar el proyecto listo para radicar o al radicarlo.
 */
export const motivoVersionModelo = pgEnum("motivo_version_modelo", ["declarar_listo", "radicar", "aprobar_formulacion", "responder_observaciones"]);

/**
 * Estado de una formulación: Hugo redacta el documento técnico por capítulos,
 * el validador lo revisa (y devuelve al formulador los capítulos con
 * observaciones), se compila el PDF y una persona lo aprueba o pide ajustes.
 */
export const estadoFormulacion = pgEnum("estado_formulacion", [
  "pendiente",
  "redactando",
  "validando",
  "compilando",
  "esperando_revision",
  "aprobada",
  "rechazada",
  "fallida",
]);

/**
 * Estados en que los agentes todavía trabajan una formulación. Un proyecto
 * tiene a lo sumo una en ellos (índice `formulaciones_una_en_proceso_uq`).
 */
export const ESTADOS_FORMULACION_EN_PROCESO = ["pendiente", "redactando", "validando", "compilando"] as const satisfies readonly (typeof estadoFormulacion.enumValues)[number][];

/** Quién escribió un mensaje del chat. */
export const rolMensaje = pgEnum("rol_mensaje", ["user", "assistant"]);

/**
 * Resultado de extraer el texto de un documento:
 * - `texto`: hay texto para mandar al modelo.
 * - `sin_texto`: PDF escaneado o imagen. Solo sirve como archivo.
 * - `no_legible`: formato que el sistema aún no lee.
 * - `danado`: el archivo no se pudo abrir.
 */
export const estadoTexto = pgEnum("estado_texto", ["texto", "sin_texto", "no_legible", "danado"]);

/**
 * De dónde viene un documento del expediente:
 * - `manual`: lo subió alguien del equipo o lo generó Hugo.
 * - `drive`: lo copia la sincronización de una carpeta de Google Drive.
 */
export const origenDocumento = pgEnum("origen_documento", ["manual", "drive"]);

/**
 * Estado de la carpeta de Google Drive vinculada a un proyecto:
 * - `activa`: se sincroniza con el botón, al abrir el proyecto y con la revisión programada.
 * - `sin_acceso`: Drive respondió que no existe o que la cuenta de servicio ya no la ve.
 * - `pausada`: el equipo detuvo la sincronización. Lo copiado se conserva.
 */
export const estadoCarpetaDrive = pgEnum("estado_carpeta_drive", ["activa", "sin_acceso", "pausada"]);

/**
 * Estado de un archivo de Drive copiado al expediente:
 * - `activo`: sigue en la carpeta.
 * - `eliminado_en_origen`: ya no aparece en la carpeta. El documento sigue en
 *   el expediente hasta que el equipo decida.
 */
export const estadoArchivoDrive = pgEnum("estado_archivo_drive", ["activo", "eliminado_en_origen"]);

/**
 * Cómo se agrupa un archivo en la biblioteca. Normativa, listas, plantillas,
 * proyectos aprobados, observaciones y precios de referencia vienen de fuera (la
 * ART, los ministerios, otras firmas, las gobernaciones y Colombia Compra). Las demás, entre ellas los proyectos que completó la firma
 * (`propios`), son conocimiento propio de Aliados Oxi (ver
 * `src/features/biblioteca/domain/categorias.ts`).
 */
/**
 * Quién lee un documento de la biblioteca: los agentes que lo reciben en su
 * contexto (evaluador, formulador, ideación) y Hugo en el chat. Un archivo
 * subido desde la app lo lee solo Hugo mientras nadie diga otra cosa.
 */
export const usoReferencia = pgEnum("uso_referencia", ["evaluador", "formulador", "chat", "ideador"]);

export const categoriaBiblioteca = pgEnum("categoria_biblioteca", [
  "normativa",
  "listas",
  "plantillas",
  "certificados",
  "diagnosticos",
  "conceptos",
  "aprobados",
  "observaciones",
  "propios",
  "precios",
]);

/**
 * En qué va una propuesta de criterios que Hugo saca de un proyecto de ejemplo
 * (ver `src/db/schema/criterios.ts`). `reemplazada`: llegó otra propuesta de la
 * misma línea que ya la incluye.
 */
export const estadoPropuestaCriterios = pgEnum("estado_propuesta_criterios", [
  "en_curso",
  "pendiente",
  "aprobada",
  "descartada",
  "reemplazada",
  "fallida",
]);

/** Qué puede hacer un correo de la tabla `accesos`: usar la app o, además, editar los datos de referencia. */
export const rolAcceso = pgEnum("rol_acceso", ["miembro", "admin"]);

/** En qué va un cambio propuesto al alcance del proyecto. */
export const estadoCambioAlcance = pgEnum("estado_cambio_alcance", ["pendiente", "confirmado", "descartado"]);

/** Quién propuso el cambio de alcance: Hugo en un chat del proyecto o alguien del equipo desde Claude. */
export const origenCambioAlcance = pgEnum("origen_cambio_alcance", ["hugo", "claude"]);

export type Modalidad = (typeof modalidad.enumValues)[number];
export type LineaInversion = (typeof lineaInversion.enumValues)[number];
export type TipoIntervencion = (typeof tipoIntervencion.enumValues)[number];
export type OpcionVinculacion = (typeof opcionVinculacion.enumValues)[number];
export type FaseProyecto = (typeof faseProyecto.enumValues)[number];
export type DocumentoRequisito = (typeof documentoRequisito.enumValues)[number];
export type ColorProyecto = (typeof colorProyecto.enumValues)[number];
export type EstadoProyecto = (typeof estadoProyecto.enumValues)[number];
export type OrigenProyecto = (typeof origenProyecto.enumValues)[number];
export type EstadoEvaluacion = (typeof estadoEvaluacion.enumValues)[number];

/**
 * Estados con dictamen vigente: la rechazada por la persona no cuenta (su
 * dictamen se descartó), y las que corren o fallaron todavía no tienen
 * dictamen. La usan el tablero y el chat de cartera.
 */
export const ESTADOS_EVALUACION_VIGENTE = ["esperando_revision", "aprobada"] as const satisfies readonly EstadoEvaluacion[];
export type EstadoIdeacion = (typeof estadoIdeacion.enumValues)[number];
export type OrigenIdeacion = (typeof origenIdeacion.enumValues)[number];
export type FaseHilo = (typeof faseHilo.enumValues)[number];
export type EstadoFormulacion = (typeof estadoFormulacion.enumValues)[number];
export type Veredicto = (typeof veredicto.enumValues)[number];
export type EtapaRequisito = (typeof etapaRequisito.enumValues)[number];
export type VerificacionRequisito = (typeof verificacionRequisito.enumValues)[number];
export type EmisorObservacion = (typeof emisorObservacion.enumValues)[number];
export type RolMensaje = (typeof rolMensaje.enumValues)[number];
export type EstadoTexto = (typeof estadoTexto.enumValues)[number];
export type OrigenDocumento = (typeof origenDocumento.enumValues)[number];
export type EstadoCarpetaDrive = (typeof estadoCarpetaDrive.enumValues)[number];
export type EstadoArchivoDrive = (typeof estadoArchivoDrive.enumValues)[number];
export type CategoriaBiblioteca = (typeof categoriaBiblioteca.enumValues)[number];
export type UsoReferencia = (typeof usoReferencia.enumValues)[number];
export type RolAcceso = (typeof rolAcceso.enumValues)[number];
export type EstadoPropuestaCriterios = (typeof estadoPropuestaCriterios.enumValues)[number];
export type MotivoVersionModelo = (typeof motivoVersionModelo.enumValues)[number];
