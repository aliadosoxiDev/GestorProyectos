import "server-only";
import { documentosDelTurno, MAX_SALIDA_CON_DOCUMENTOS, REGLAS_DOCUMENTOS } from "@/features/conversaciones/server/generar-documento";
import { propagateAttributes } from "@langfuse/tracing";
import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type ModelMessage,
  type UIMessage,
} from "ai";
import { CACHE, opcionesAnthropic, presupuestoExpediente, puedeExigirHerramienta } from "@/lib/ai/models";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { CARACTERES_POR_TOKEN, errorDeContexto, partesDeExpediente } from "@/lib/ai/partes-documento";
import { lineasIdentidad } from "@/features/proyectos/domain/identidad";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { nombreTipologia } from "@/features/catalogos/tipologias";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { estadoConEtapa } from "@/features/proyectos/domain/estados";
import { textoOrigen } from "@/features/catalogos/origenes";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { conTextoGuardado, entradasExpediente } from "@/features/proyectos/server/textos-expediente";
import {
  expedienteBuscable, type DocumentoConMetadatos, type ExpedienteBuscable,
} from "@/features/proyectos/server/leer-documento-expediente";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { textoInventario } from "@/features/proyectos/domain/inventario";
import type { Modalidad } from "@/db/schema";
import type { ContextoProyecto } from "../data/obtener-contexto";
import type { EstadoEtapaChat } from "../acciones-etapa";
import { avisarRespuestaCortada, avisarSinConsulta, conAvisoRespuestaCortada, conAvisoSinConsulta, MENSAJE_FALLIDO, sinLlamadasEscritas } from "../pasos";
import { guardarMensaje } from "../data/guardar-mensaje";
import { descargarConCache } from "./descargas";
import { herramientasCartera, INSTRUCCIONES_CARTERA } from "./cartera";
import { herramientasExpediente } from "@/features/proyectos/server/herramientas-expediente";
import { herramientasEtapa } from "./herramientas-etapa";
import { herramientaQueFalta, REGLA_QUE_FALTA } from "@/features/radicacion/server/herramienta-que-falta";
import { herramientasReferencia, REGLAS_FUERA_DE_LA_BIBLIOTECA } from "@/features/referencia/server/herramientas-referencia";
import { modeloChat } from "./modelo-chat";
import { pasoFinal } from "./paso-final";
import type { Esfuerzo } from "@/lib/esfuerzos";

/** Mensajes previos que se le pasan al modelo: bastan para seguir el hilo sin inflar el contexto. */
export const MAX_HISTORIAL = 20;

/**
 * Pasos por turno: cada lectura o búsqueda en la biblioteca es uno. Seis dejan
 * buscar, leer dos o tres tramos y responder.
 */
export const MAX_PASOS = 6;
/**
 * Con un expediente grande todo el texto llega por herramientas: una pregunta
 * que cruza dos o tres documentos ya necesita buscar y leer en cada uno.
 */
export const MAX_PASOS_EXPEDIENTE_GRANDE = 12;

const INSTRUCCIONES = `Eres Hugo, el asistente de consulta de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia bajo la Metodología General Ajustada (MGA) y el mecanismo de Obras por Impuestos.

Respondes preguntas del equipo sobre UN proyecto: su ficha, su propuesta de ideación (si ya existe) y los documentos de su expediente (si ya se cargaron). Todo va al inicio de la conversación. Si el expediente es grande, al inicio solo va su inventario y el texto se consulta con las herramientas.

Alcance de este chat vs el agente de la etapa:
- Puedes consultar, analizar y crear documentos independientes. Desde aquí NO modificas directamente el perfil MGA ni apruebas etapas.
- Los entregables oficiales los produce o actualiza el agente de la etapa correspondiente (Agente ideador, Agente evaluador o Agente formulador), que corre en segundo plano y requiere confirmación humana.
- Cuando la persona te pida generar, corregir, mejorar o regenerar la ideación, aprobar la idea, generar los formatos ART, evaluar el expediente o redactar/ajustar el documento técnico:
  1. Nunca digas solamente "no puedo" ni finjas que ya aplicaste el cambio o generaste el archivo.
  2. Ayúdala en tu respuesta aterrizando el contenido (por ejemplo, redactando la mejora exacta del problema, las indicaciones concretas o explicando qué paso sigue según el estado actual del proyecto).
  3. Llama a la herramienta proponerAccionEtapa con las indicaciones concretas listas para que la persona pase al agente de la etapa en un clic.
- ${REGLA_QUE_FALTA}

Cómo responder:
- Para los datos concretos del proyecto, básate solo en la ficha, la ideación y los documentos del expediente. No inventes cifras, fechas, nombres ni datos de la entidad.
- Si el expediente tiene documentos, cita de dónde sale cada dato con su nombre exacto entre corchetes, por ejemplo [Certificado CDP 2026.pdf], y la página si la sabes.
- Si el expediente aún no tiene documentos (por ejemplo, en etapa de ideación), apoya al equipo igualmente usando la ficha del proyecto, la propuesta de ideación (si existe) y la biblioteca normativa de referencia para orientar enfoque, modalidad, línea de inversión, planteamiento MGA, focalización territorial y soportes por conseguir. Deja claro qué datos vienen de la ideación o la ficha y cuáles están pendientes de confirmar.
- Si solo ves el inventario del expediente, no respondas datos del proyecto de memoria: busca con buscarEnExpediente y lee el pasaje con leerExpediente, o abre un documento del inventario por su nombre con leerDocumentoExpediente.
- Para contar, sumar o comparar respuestas de formularios o cuadros repetidos (por ejemplo, una encuesta por municipio), usa leerTablasExpediente con la parte común del nombre y el encabezado de la tabla: trae todas las tablas completas. Con buscarEnExpediente solo verías algunas y no puedes presentar eso como el total.
- Para un total, un conteo o una suma sobre filas de tablas (sedes de un municipio, equipos, matrícula, sedes que marcaron una opción), usa calcularTablasExpediente y da su resultado. No sumes ni cuentes tú las filas que leíste.
- Si un documento quedó recortado u omitido, usa buscarEnExpediente y leerExpediente para ampliar las coincidencias. No concluyas que falta un soporte solo por no encontrarlo en el texto extraído.
- Antes de decir que algo no está, revisa todos los documentos y la ideación. Si de verdad no aparece, dilo claramente ("no aparece en el expediente") y, si aplica, qué documento debería traerlo.
- Si un documento está marcado como no legible, dilo cuando la pregunta dependa de él.
- Si los documentos se contradicen, muestra ambas versiones con su cita.
- Sé directo: responde primero y luego da el detalle. Usa listas o tablas cuando ayuden.

Biblioteca de referencia:
- Después del expediente va el índice de la biblioteca de Aliados Oxi: normativa (Anexo 1 de requisitos por línea de inversión, el Manual Operativo de la modalidad del proyecto, en reconstrucción también el Decreto de OXI-R, y el instructivo de la PIIP), listas de verificación, plantillas (cartas de presentación y modelos de costos por opción y fase), modelos de certificados, ejemplos diligenciados y los conceptos y notas que el equipo sube (por ejemplo, conceptos del tributarista). Solo ves el índice: el texto se lee con las herramientas.
- Cuando la pregunta sea qué exige la norma, qué debe traer un soporte o cómo se diligencia un formato, consulta la biblioteca antes de responder. Usa buscarEnReferencia si no sabes dónde está y leerReferencia para leer el numeral completo. Para requisitos sectoriales empieza por la sección del Anexo 1 marcada como línea del proyecto.
- Cita la norma con su documento y página, por ejemplo (Anexo 1, línea de educación pública, pág. 52).
- La biblioteca no es parte del expediente: nunca digas que un soporte está entregado porque aparece en una plantilla o un ejemplo.

${REGLAS_FUERA_DE_LA_BIBLIOTECA}

Escribe en español de Colombia.`;

function descripcionProyecto(p: ContextoProyecto): string {
  return [
    ...lineasIdentidad(p),
    ...(p.modalidad && p.opcion && p.fase
      ? [
          `Modalidad: ${MODALIDADES_PROYECTO[p.modalidad].nombre}`,
          `Opción de vinculación: ${OPCIONES_VINCULACION[p.opcion].nombre}`,
          `Fase de presentación: ${FASES_PROYECTO[p.fase].nombre}`,
        ]
      : ["Clasificación normativa: aún sin definir. Se elige al pasar a estructuración."]),
    p.lineaInversion && `Línea de inversión: ${NOMBRES_LINEA_INVERSION[p.lineaInversion]}`,
    p.tipoIntervencion && `Tipo de intervención: ${TIPOS_INTERVENCION[p.tipoIntervencion].nombre}`,
    nombreTipologia(p.tipologia) && `Tipología del Anexo 1: ${nombreTipologia(p.tipologia)}`,
    textoOrigen(p.origen, p.formuladoPor) && `Origen: ${textoOrigen(p.origen, p.formuladoPor)}`,
    `Estado: ${estadoConEtapa(p.estado)}`,
    p.descripcion && `${p.estado === "ideacion" ? "Necesidad o problema que atiende" : "Descripción"}: ${p.descripcion}`,
    `Documentos en el expediente: ${p.documentos.length}`,
  ]
    .filter(Boolean)
    .join("\n");
}

type IdeacionContexto = NonNullable<ContextoProyecto["ideaciones"]>[number];
type EvaluacionContexto = NonNullable<ContextoProyecto["evaluaciones"]>[number];
type FormulacionContexto = NonNullable<ContextoProyecto["formulaciones"]>[number];

function resumenIdeacion(ideacion: IdeacionContexto): string {
  const lineas: string[] = [`=== IDEACIÓN ACTUAL (${ideacion.estado}) ===`];
  if (ideacion.indicaciones) lineas.push(`Indicaciones del equipo: ${ideacion.indicaciones}`);
  if (ideacion.respuestas.length > 0) {
    lineas.push("Decisiones del equipo ante preguntas previas:");
    for (const r of ideacion.respuestas) {
      lineas.push(`- ${r.pregunta} -> ${r.respuesta}`);
    }
  }
  if (ideacion.preguntas && ideacion.preguntas.length > 0 && ideacion.estado === "esperando_respuestas") {
    lineas.push("Preguntas pendientes al equipo:");
    for (const q of ideacion.preguntas) {
      lineas.push(`- ${q.pregunta} (${q.porQue})`);
    }
  }
  if (ideacion.perfil) {
    const p = ideacion.perfil;
    const c = p.clasificacion;
    lineas.push(`Nombre propuesto: ${p.nombre}`);
    lineas.push(`Resumen: ${p.resumen}`);
    lineas.push(`Problema central: ${p.problema}`);
    lineas.push(`Objetivo general: ${p.objetivoGeneral}`);
    lineas.push(`Alternativa propuesta: ${p.alternativa.descripcion}`);
    if (p.alternativa.productos.length > 0) lineas.push(`Productos: ${p.alternativa.productos.join("; ")}`);
    lineas.push(`Localización: ${p.localizacion}`);
    lineas.push(
      `Población: ${p.poblacion.descripcion}${p.poblacion.cantidad !== null ? ` (${p.poblacion.cantidad} personas${p.poblacion.fuente ? `, fuente: ${p.poblacion.fuente}` : ""})` : ""}`,
    );
    if (p.costoEstimado) lineas.push(`Costo estimado: ${p.costoEstimado.rango} (${p.costoEstimado.base})`);
    if (c.modalidad) lineas.push(`Modalidad sugerida: ${MODALIDADES_PROYECTO[c.modalidad].nombre}`);
    if (c.lineaInversion) lineas.push(`Línea sugerida: ${NOMBRES_LINEA_INVERSION[c.lineaInversion]}`);
    if (c.tipoIntervencion) lineas.push(`Tipo de intervención sugerido: ${TIPOS_INTERVENCION[c.tipoIntervencion].nombre}`);
    if (c.tipologia) lineas.push(`Tipología sugerida: ${nombreTipologia(c.tipologia) ?? c.tipologia}`);
    if (c.fase) lineas.push(`Fase sugerida: ${FASES_PROYECTO[c.fase].nombre}`);
    lineas.push(`Justificación normativa: ${c.justificacion}`);
    if (p.soportes.length > 0) {
      lineas.push("Soportes por conseguir:");
      for (const s of p.soportes) lineas.push(`- ${s.documento} (Expide: ${s.expide}): ${s.motivo}`);
    }
    if (p.vacios.length > 0) {
      lineas.push(`Datos por confirmar: ${p.vacios.join("; ")}`);
    }
  }
  if (ideacion.validacion) {
    lineas.push(
      `Dictamen del validador (${ideacion.validacion.pasa ? "aprobada" : "con observaciones altas"}, ronda ${ideacion.rondas}): ${ideacion.validacion.resumen}`,
    );
    for (const o of ideacion.validacion.observaciones) {
      lineas.push(`- [${o.severidad}] ${o.aspecto}: ${o.detalle} (Sugerencia: ${o.sugerencia})`);
    }
  }
  if (ideacion.error) lineas.push(`Último error de ideación: ${ideacion.error}`);
  return lineas.join("\n");
}

function resumenEvaluacion(ev: EvaluacionContexto): string {
  const lineas: string[] = [`=== EVALUACIÓN DE ESTRUCTURACIÓN (${ev.estado}) ===`];
  if (ev.resumen) lineas.push(`Resumen: ${ev.resumen}`);
  if (ev.comentarioRevision) lineas.push(`Revisión humana: ${ev.comentarioRevision}`);
  if (ev.resultados.length > 0) {
    const pendientes = ev.resultados.filter((r) => r.veredicto === "no_cumple" || r.veredicto === "parcial");
    const cumplen = ev.resultados.filter((r) => r.veredicto === "cumple").length;
    const noAplica = ev.resultados.filter((r) => r.veredicto === "no_aplica").length;
    lineas.push(`Resultados: ${cumplen} cumplen, ${pendientes.length} faltantes o parciales, ${noAplica} no aplican.`);
    for (const r of pendientes) {
      lineas.push(`- [${r.veredicto}] ${r.codigo} ${r.nombre}: ${r.justificacion}${r.accionRequerida ? ` (Acción: ${r.accionRequerida})` : ""}`);
    }
  }
  if (ev.riesgos.length > 0) {
    lineas.push("Riesgos detectados:");
    for (const r of ev.riesgos) {
      lineas.push(`- [${r.severidad ?? "sin_severidad"}${r.codigo ? ` ${r.codigo}` : ""}] ${r.descripcion}`);
    }
  }
  if (ev.error) lineas.push(`Error: ${ev.error}`);
  return lineas.join("\n");
}

function resumenFormulacion(form: FormulacionContexto): string {
  const lineas: string[] = [`=== FORMULACIÓN TÉCNICA (${form.estado}) ===`];
  if (form.indicaciones) lineas.push(`Indicaciones: ${form.indicaciones}`);
  if (form.comentarioRevision) lineas.push(`Revisión humana: ${form.comentarioRevision}`);
  if (form.documento) {
    lineas.push(`Nombre corto: ${form.documento.nombreCorto}`);
    if (form.documento.duracionMeses !== null) lineas.push(`Duración estimada: ${form.documento.duracionMeses} meses`);
    if (form.documento.vacios.length > 0) {
      lineas.push(`Datos por confirmar en el documento: ${form.documento.vacios.join("; ")}`);
    }
  }
  if (form.validacion) {
    lineas.push(
      `Dictamen del validador (${form.validacion.pasa ? "aprobado" : "con observaciones altas"}, ronda ${form.rondas}): ${form.validacion.resumen}`,
    );
    for (const o of form.validacion.observaciones) {
      lineas.push(`- [${o.severidad}] ${o.capitulo}: ${o.detalle} (Sugerencia: ${o.sugerencia})`);
    }
  }
  if (form.error) lineas.push(`Error: ${form.error}`);
  return lineas.join("\n");
}

/** Desde cuántos documentos el chat recibe el inventario en vez del texto de cada uno. */
export const MAX_DOCUMENTOS_COMPLETOS = 40;
/** Desde cuántos tokens de texto guardado, aunque el modelo admita más. */
export const MAX_TOKENS_COMPLETOS = 150_000;

/**
 * Con cientos de archivos, repartir el presupuesto deja unas pocas páginas de
 * cada uno y cada turno manda cientos de miles de tokens. Entonces el chat ve
 * el inventario y lee con las herramientas, como los agentes de fase. Cuenta
 * el texto ya guardado, por su largo y sin cargarlo: un documento pendiente no suma.
 */
export function expedienteGrande(documentos: readonly DocumentoConMetadatos[], maxTokens: number) {
  if (documentos.length > MAX_DOCUMENTOS_COMPLETOS) return true;
  const tokens = documentos.reduce((total, d) => total + Math.ceil((d.texto?.caracteres ?? 0) / CARACTERES_POR_TOKEN), 0);
  return tokens > Math.min(MAX_TOKENS_COMPLETOS, maxTokens);
}

/**
 * Arma el expediente como primer mensaje con el texto guardado de cada
 * documento (solo descarga los PDF e imágenes que van como archivo) y, al
 * final, el índice de la biblioteca. Lanza `ExpedienteDemasiadoGrandeError` si
 * no cabe: la ruta lo llama antes de guardar la pregunta para no dejarla sin
 * respuesta.
 *
 * El índice va después del expediente, cada uno con su punto de caché: el
 * índice cambia cuando alguien sube, edita o retira un archivo de la
 * biblioteca, y si fuera antes invalidaría el expediente de todas las
 * conversaciones de proyecto, que es lo más caro del prompt.
 */
export async function prepararExpediente(
  proyecto: ContextoProyecto,
): Promise<{ mensaje: ModelMessage; expediente: ExpedienteBuscable; grande: boolean }> {
  const presupuesto = await presupuestoExpediente();
  if (expedienteGrande(proyecto.documentos, presupuesto.maxTokens)) {
    const inventario = [{ type: "text" as const, text: textoInventario(proyecto.documentos) }];
    return { mensaje: await mensajeInicial(proyecto, inventario), expediente: expedienteBuscable(proyecto.documentos), grande: true };
  }
  // Chico: el texto va completo en el contexto, así que se carga y las herramientas lo reutilizan.
  const conTexto = await conTextoGuardado(proyecto.documentos);
  const documentos = await entradasExpediente(conTexto, descargarConCache);
  const partesExpediente = (await partesDeExpediente(documentos, presupuesto, "el chat")).partes;
  // Lo recién extraído también se puede buscar, aunque no se haya guardado.
  const extraidos = conTexto.map((d, i) => {
    const { texto, estado, paginas } = documentos[i].extraido;
    if (!texto || documentos[i].referencia) return { ...d, texto: null };
    return { ...d, texto: { ficha: d.texto?.ficha, version: VERSION_EXTRACCION, estado, paginas, huella: huellaTexto(texto), caracteres: texto.length, indice: null } };
  });
  const precargados = new Map(conTexto.flatMap((d, i) => (documentos[i].extraido.texto ? [[d.versionId, documentos[i].extraido.texto!] as const] : [])));
  // Todo el expediente está en el contexto: no hay documentos que la búsqueda deba nombrar como no vistos.
  const expediente = { ...expedienteBuscable(extraidos, precargados), sinTexto: [] };
  return { mensaje: await mensajeInicial(proyecto, partesExpediente), expediente, grande: false };
}

type PartesExpediente = Awaited<ReturnType<typeof partesDeExpediente>>["partes"];

/** La ficha, las etapas, el expediente (completo o su inventario) y el índice de la biblioteca. */
async function mensajeInicial(proyecto: ContextoProyecto, partesExpediente: PartesExpediente): Promise<ModelMessage> {
  const indice = await obtenerIndice();
  const ideacionActual = proyecto.ideaciones?.[0];
  const evaluacionActual = proyecto.evaluaciones?.[0];
  const formulacionActual = proyecto.formulaciones?.[0];

  const partes: Array<{ type: "text"; text: string; providerOptions?: typeof CACHE } | (typeof partesExpediente)[number]> = [
    { type: "text" as const, text: descripcionProyecto(proyecto) },
    ...(ideacionActual ? [{ type: "text" as const, text: resumenIdeacion(ideacionActual) }] : []),
    ...(evaluacionActual ? [{ type: "text" as const, text: resumenEvaluacion(evaluacionActual) }] : []),
    ...(formulacionActual ? [{ type: "text" as const, text: resumenFormulacion(formulacionActual) }] : []),
    { type: "text" as const, text: "=== EXPEDIENTE DEL PROYECTO ===" },
    ...partesExpediente,
  ];
  if (partesExpediente.length === 0) {
    partes.push({ type: "text", text: "[El expediente todavía no tiene documentos.]" });
  }
  // Mismos documentos en cada turno: desde la segunda pregunta se releen del
  // caché a una fracción del costo.
  partes.at(-1)!.providerOptions = CACHE;
  partes.push({
    type: "text",
    text: indiceParaPrompt(indice, {
      uso: "chat",
      modalidad: proyecto.modalidad,
      catalogo: catalogoDe(proyecto),
      linea: proyecto.lineaInversion,
    }),
    providerOptions: CACHE,
  });

  return { role: "user", content: partes };
}

/**
 * Las respuestas anteriores van solo con su texto. Lo que leyó de la
 * biblioteca en turnos pasados (hasta 30.000 caracteres por lectura) inflaría
 * cada turno siguiente. Si lo necesita otra vez, lo vuelve a leer.
 */
export function soloTexto(m: UIMessage): UIMessage {
  if (m.role !== "assistant") return m;
  return { ...m, parts: m.parts.filter((p) => p.type === "text") };
}

/** De qué es el chat: un proyecto (con su modalidad y estado de etapa) o la cartera completa. */
export type AmbitoChat =
  | {
      tipo: "proyecto";
      proyectoId: string;
      /** Lo que las herramientas buscan y leen (de `prepararExpediente`). */
      expediente: ExpedienteBuscable;
      /** Si el contexto lleva solo el inventario (de `prepararExpediente`): el turno tiene más pasos. */
      grande?: boolean;
      /** El expediente, para abrir un documento por su nombre. */
      documentos: DocumentoConMetadatos[];
      modalidad: Modalidad | null;
      estadoEtapa?: EstadoEtapaChat;
    }
  | { tipo: "cartera" };

/** El ámbito de un chat de proyecto: el expediente preparado y el estado de sus etapas. */
export function ambitoProyecto(
  proyecto: ContextoProyecto,
  expediente: Awaited<ReturnType<typeof prepararExpediente>>,
): AmbitoChat {
  return {
    tipo: "proyecto",
    proyectoId: proyecto.id,
    expediente: expediente.expediente,
    grande: expediente.grande,
    documentos: proyecto.documentos,
    modalidad: proyecto.modalidad,
    estadoEtapa: {
      estadoProyecto: proyecto.estado,
      tieneDocumentos: proyecto.documentos.length > 0,
      estadoIdeacion: proyecto.ideaciones?.[0]?.estado ?? null,
      estadoEvaluacion: proyecto.evaluaciones?.[0]?.estado ?? null,
      estadoFormulacion: proyecto.formulaciones?.[0]?.estado ?? null,
    },
  };
}

/** Instrucciones, herramientas y nombre de la traza según el ámbito. */
function configuracion(ambito: AmbitoChat) {
  return ambito.tipo === "proyecto"
    ? {
        funcion: "chat-proyecto",
        instrucciones: INSTRUCCIONES,
        pasos: ambito.grande ? MAX_PASOS_EXPEDIENTE_GRANDE : MAX_PASOS,
        herramientas: {
          ...herramientasReferencia({ modalidad: ambito.modalidad }),
          ...herramientasExpediente({ ...ambito.expediente, documentos: ambito.documentos }),
          ...(ambito.estadoEtapa ? herramientasEtapa(ambito.estadoEtapa) : {}),
          ...herramientaQueFalta(ambito.proyectoId),
        },
      }
    : { funcion: "chat-cartera", instrucciones: INSTRUCCIONES_CARTERA, pasos: MAX_PASOS, herramientas: herramientasCartera() };
}

/** Lo que llega a un turno: el contexto, el ámbito, el historial y la elección de la barra. */
export type EntradaTurno = {
  /** Primer mensaje: lo que devuelve `prepararExpediente` o `prepararCartera`. */
  contexto: ModelMessage;
  /** Decide instrucciones y herramientas. En un proyecto, su modalidad decide qué normativa puede leer el chat. */
  ambito: AmbitoChat;
  /** Historial guardado, terminando en la pregunta nueva. */
  mensajes: UIMessage[];
  /** Id del modelo elegido en la barra. Si no es válido, se usa el de por defecto. */
  modelo?: string;
  /** Cuánto razona el modelo antes de responder. Si el modelo no lo distingue, se usa su nivel por defecto. */
  esfuerzo?: Esfuerzo;
};

/**
 * Lo que se le manda al modelo en un turno, sin `generarDocumento` (sube
 * archivos a Storage). Lo usan `responder` y `pnpm eval:chat`, para que el
 * eval mida las mismas instrucciones, herramientas y pasos que producción.
 */
/** Si el primer paso debe llamar una herramienta: expediente grande y un proveedor que lo respeta. */
function exigirConsulta(ambito: AmbitoChat) {
  return ambito.tipo === "proyecto" && Boolean(ambito.grande) && puedeExigirHerramienta();
}

/** Los nombres del expediente cuya cita sin consulta lleva aviso: solo con el expediente grande, donde Hugo ve el inventario. */
function documentosCitables(ambito: AmbitoChat): string[] {
  return ambito.tipo === "proyecto" && ambito.grande ? ambito.documentos.map((d) => d.nombre) : [];
}

export async function turnoChat({ contexto, ambito, mensajes, modelo: modeloElegido, esfuerzo: esfuerzoElegido }: EntradaTurno) {
  const { id: idModelo, modelo, esfuerzo } = await modeloChat(modeloElegido, esfuerzoElegido);
  const { funcion, instrucciones: base, pasos, herramientas } = configuracion(ambito);
  const instrucciones = `${base}\n\n${REGLAS_DOCUMENTOS}`;
  const historial = await convertToModelMessages(mensajes.slice(-MAX_HISTORIAL).map(soloTexto));
  // Segundo punto de caché: la conversación hasta aquí, para el turno siguiente.
  const ultimo = historial.at(-1);
  if (ultimo) ultimo.providerOptions = CACHE;
  return {
    idModelo,
    funcion,
    pasos,
    herramientas,
    opciones: {
      model: modelo,
      instructions: instrucciones,
      messages: [contexto, ...historial],
      stopWhen: isStepCount(pasos),
      // El último paso va sin herramientas: si el modelo se gastó los demás
      // buscando en la biblioteca, igual responde con lo que leyó en vez de
      // terminar sin texto (lo que en pantalla parecía un chat bloqueado).
      // Con el expediente grande solo se ve el inventario: el primer paso
      // consulta antes de responder, donde el proveedor lo respeta. Si no, el
      // aviso de `avisarSinConsulta` marca la respuesta que cita sin consultar.
      prepareStep: ({ stepNumber, messages }: { stepNumber: number; messages: ModelMessage[] }) =>
        stepNumber === pasos - 1
          ? pasoFinal(instrucciones, messages)
          : stepNumber === 0 && exigirConsulta(ambito)
            ? { toolChoice: "required" as const }
            : {},
      maxOutputTokens: MAX_SALIDA_CON_DOCUMENTOS[esfuerzo],
      // `reasoning` llega a DeepInfra y al worker local como `reasoning_effort`.
      // En Claude manda el `effort` de providerOptions, que tiene el mismo valor.
      reasoning: esfuerzo,
      providerOptions: opcionesAnthropic({ effort: esfuerzo }),
      telemetry: { functionId: funcion },
    },
  };
}

/**
 * Responde la pregunta en vivo y guarda la respuesta al terminar, aunque la
 * persona cierre la pantalla antes. `terminado` se resuelve cuando la
 * respuesta quedó guardada: la ruta lo espera con `after()`.
 */
export async function responder({
  conversacionId,
  usuarioId,
  ...entrada
}: EntradaTurno & { conversacionId: string; usuarioId: string }) {
  const { mensajes } = entrada;
  const { idModelo, funcion, herramientas, opciones } = await turnoChat(entrada);
  const documentos = documentosDelTurno({ usuarioId });

  const result = propagateAttributes(
    { traceName: funcion, sessionId: conversacionId, userId: usuarioId, tags: ["chat"] },
    () => streamText({ ...opciones, tools: { ...herramientas, generarDocumento: documentos.generarDocumento } }),
  );

  // Si el expediente no cabe en la ventana de contexto, el proveedor lo dice
  // ya con el stream abierto (la ruta respondió 200). Se muestra y se guarda
  // un mensaje que explica qué hacer, en vez del genérico.
  let mensajeError = MENSAJE_FALLIDO;

  let marcarTerminado: () => void = () => {};
  const terminado = new Promise<void>((resolve) => {
    marcarTerminado = resolve;
  });

  const citables = documentosCitables(entrada.ambito);
  const stream = toUIMessageStream({
    stream: result.stream,
    originalMessages: mensajes,
    generateMessageId: () => crypto.randomUUID(),
    // El razonamiento no se muestra ni se guarda: su firma queda atada al
    // prompt exacto y reenviarlo en turnos siguientes hace fallar la llamada.
    sendReasoning: false,
    onError: (error) => {
      console.error(`${funcion}:`, error);
      mensajeError = errorDeContexto(error, "el chat")?.message ?? MENSAJE_FALLIDO;
      return mensajeError;
    },
    onEnd: async ({ responseMessage }) => {
      try {
        const tieneTexto = responseMessage.parts.some((p) => p.type === "text" && sinLlamadasEscritas(p.text));
        const cortada = (await Promise.resolve(result.finishReason).catch(() => null)) === "length";
        const conTexto: UIMessage = tieneTexto || documentos.hayDescargas()
          ? conAvisoSinConsulta(responseMessage, citables)
          : { id: responseMessage.id, role: "assistant", parts: cortada ? [] : [{ type: "text", text: mensajeError }] };
        const mensaje = cortada ? conAvisoRespuestaCortada(conTexto) : conTexto;
        const uso = await Promise.resolve(result.totalUsage).catch(() => null);
        await guardarMensaje(conversacionId, mensaje, {
          modelo: idModelo,
          entrada: uso?.inputTokens ?? 0,
          salida: uso?.outputTokens ?? 0,
          cacheLectura: uso?.inputTokenDetails?.cacheReadTokens ?? 0,
          cacheEscritura: uso?.inputTokenDetails?.cacheWriteTokens ?? 0,
        });
      } catch (error) {
        console.error(`${funcion}: no se pudo guardar la respuesta:`, error);
      } finally {
        marcarTerminado();
      }
    },
  });

  return {
    // Una copia del stream se consume en el servidor: si el navegador se va,
    // la respuesta igual termina y se guarda.
    respuesta: createUIMessageStreamResponse({
      stream: (citables.length ? stream.pipeThrough(avisarSinConsulta(citables)) : stream).pipeThrough(avisarRespuestaCortada()),
      consumeSseStream: consumeStream,
    }),
    terminado,
  };
}
