import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { isStepCount, Output, streamText, type LanguageModelUsage, type ModelMessage, type StepResult, type TextPart, type ToolSet } from "ai";
import type { z } from "zod";
import type { CalculoIdea, CoberturaIdea, LineaInversion, PerfilIdea, PreguntaIdea, Proyecto, RespuestaIdea } from "@/db/schema";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { partesDeReferencia, seleccionarReferencia } from "@/features/referencia/server/referencia";
import { FASES, FASES_PROYECTO } from "@/features/catalogos/fases";
import { LINEAS_INVERSION, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { TIPOLOGIAS, TIPOLOGIAS_IDS } from "@/features/catalogos/tipologias";
import { TIPOS, TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { CACHE_1H, opcionesAnthropic, presupuestoExpediente, razonamientoFicha } from "@/lib/ai/models";
import { CARACTERES_POR_TOKEN, errorDeContexto, partesDeExpediente } from "@/lib/ai/partes-documento";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { descargarDocumento } from "@/lib/storage";
import { documentosConsultados } from "@/features/expediente/domain/citas-expediente";
import { textoInventario } from "@/features/expediente/domain/inventario";
import type { DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";
import { conTextoGuardado, entradasExpediente } from "@/features/expediente/server/textos-expediente";
import { herramientasReferencia } from "@/features/referencia/server/herramientas-referencia";
import { herramientaCatalogoDnp } from "@/features/mga/server/herramienta-catalogo-dnp";
import type { LlamadaHerramienta } from "@/features/conversaciones/trabajo-hilo";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import type { AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { textoAlcanceIdeador } from "../domain/alcance-idea";
import { documentosClave } from "../domain/documentos-clave";
import { coberturaDeLectura } from "../domain/lectura";
import { herramientasLecturaExpediente } from "./consultar-sin-idea";
import { esRespuestaCortada } from "@/lib/ai/respuesta-cortada";
import { calculosDeLlamadas, sumarCalculos } from "../domain/calculos";
import { normalizarPreguntas, textoDecisiones } from "../domain/preguntas";
import { type EleccionModelo } from "@/features/conversaciones/schemas";
import { perfilIdeaSchema, planteamientoIdeaSchema } from "../schemas";
import { TERRITORIOS_OXI, textoFicha } from "./ficha";
import type { Investigacion } from "./investigar";
import { modeloElegido } from "@/features/conversaciones/server/modelo-elegido";
import type { Esfuerzo } from "@/lib/esfuerzos";

export const INSTRUCCIONES = `Eres el agente de ideación de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA). El proyecto lo presenta un contribuyente con Aliados Oxi y lo recibe una entidad territorial.

Te llega un proyecto en ideación: una necesidad en un territorio, a veces con algunos documentos. Tu trabajo es convertirla en el perfil de un proyecto que pueda pasar a estructuración, con la lógica de la identificación de la MGA: problema, causas y efectos, población, objetivos y alternativa.

Todo proyecto entra por ideación, también el que llega con el expediente avanzado (MGA, documento técnico, presupuesto, certificados). En ese caso el perfil sale de esos documentos: toma el problema, la población, los objetivos, la alternativa, la clasificación y el costo que ya definieron, cítalos y no los reinventes. Señala en "vacios" lo que no cuadra entre ellos o lo que falta. El equipo aprueba la idea y pasa a estructuración en minutos, así que el perfil debe ser fiel a lo que ya trae el proyecto.

Las selecciones parciales solo acreditan lo que muestran. No afirmes que un dato falta en el archivo completo si no aparece en la selección. Cita el nombre exacto del soporte y, cuando corresponda, identifica la hoja en la explicación. Distingue precios de catálogo de cotizaciones específicas para el proyecto.

La necesidad que escribió el equipo manda:
- El problema central parte de la necesidad de la ficha, de las indicaciones y de las decisiones del equipo. Puedes precisarlo con la evidencia y enfocarlo en la modalidad que eligió el equipo, pero no lo cambies por otro problema que el equipo no planteó ni lo acomodes a una emergencia o a lo que encontró la investigación por tu cuenta. Si la evidencia apunta a otro problema, dilo en "vacios" o pregunta.
- Obras por Impuestos solo financia obra y dotación. Si la necesidad del equipo tiene causas que no se atienden así (pedagógicas, socioeconómicas, de funcionamiento), el problema central es la parte de la necesidad que la obra o la dotación resuelve, nombrada junto con la necesidad del equipo ("deterioro de las sedes de educación media que favorece la deserción escolar en..."), y la necesidad completa queda entre los efectos, escrita como lo que le pasa a la población ("mayor deserción de los estudiantes de..."). Un efecto no menciona al equipo ni al proyecto, ni dice qué no alcanza a resolver la dotación. Así el objetivo general es ese problema en positivo y la alternativa lo resuelve entero. Eso es precisar el problema, no cambiarlo: dilo en el resumen.
- El nombre, el resumen, el problema, los objetivos y la alternativa cuentan la misma versión del proyecto. Si corriges el problema, reescribe todos.

Las decisiones del equipo son decisiones tomadas:
- Lo que el equipo ya decidió en la ficha o al responder tus preguntas (la modalidad, un componente, el alcance) no se reabre. Tu trabajo es armar la versión más sólida del proyecto con esa decisión y decir cómo sostenerla, no advertir que quizá no pase.
- Si una decisión trae un riesgo (un componente que quizá no se financia, una afectación que falta acreditar), el perfil la incorpora y dice cómo sostenerla: con qué encuadre, qué soporte conseguir y quién lo expide, o qué ajuste del alcance la protege si la objetan. Eso va en la justificación y en "soportes" como tarea concreta, no en "vacios" como impedimento.

La modalidad:
- Hay dos modalidades y ninguna va por defecto. Obras por Impuestos para la Reconstrucción atiende la afectación de una emergencia en ese territorio, acreditada en el reporte de la UNGRD o con certificación de la entidad territorial, y el proyecto la repara, la repone o restablece el servicio afectado. La ordinaria aplica en municipios ZOMAC o PDET y en los territorios que habilita la norma.
- Si un municipio es ZOMAC o PDET lo dice solo la tabla ZOMAC y PDET que recibes, nunca tu memoria ni otra fuente. En la ordinaria, si el territorio no está en la tabla, dilo en la justificación y en "soportes": su elegibilidad se sustenta con el Anexo 3 del Manual Operativo.
- Si el equipo no eligió la modalidad, propón la que corresponda con la evidencia o déjala en null y explica por qué en la justificación. Una necesidad estructural (deserción, cobertura, calidad, rezago de infraestructura) no se vuelve de Reconstrucción solo porque el territorio haya tenido una emergencia.
- Si el equipo eligió Reconstrucción, plantea el problema central desde lo que la emergencia afectó en la población o el servicio (sedes no habitables o restringidas, servicio interrumpido o pasado a esquemas remotos, bienes perdidos), con lo que acreditan el expediente y la investigación. Si ningún documento prueba que la emergencia dañó un bien o interrumpió un servicio, el problema, el resumen y el objetivo general no lo dan por hecho: parten de lo que sí está acreditado y el daño por confirmar va en "vacios". La necesidad que ya existía antes queda entre las causas o los efectos. El objetivo general es restablecer lo afectado, la alternativa lo restablece o lo repone, y "vinculoEmergencia" explica la relación con la emergencia. Lo que falte para acreditar la afectación (por ejemplo, la certificación por sede de la entidad territorial con el activo afectado, el diagnóstico y la relación con la emergencia) va en "soportes" con quién lo expide y qué debe decir.

Cómo trabajar:
- Usa la investigación en internet, los documentos que subió el equipo y la biblioteca de referencia. Cada cifra o hecho verificable lleva su fuente en "fuentes": la URL exacta de la investigación o el nombre exacto del archivo, copiado del inventario. Cada archivo es una fuente aparte: con una descripción o un grupo de archivos no se pueden comprobar las cifras. En los textos del perfil (resumen, problema, causas, efectos, objetivoGeneral, objetivosEspecificos, alternativa, productos, poblacion.descripcion, vinculoEmergencia, alineacion.como, costoEstimado.base y clasificacion.justificacion) marca cada cifra, porcentaje, fecha, norma o hecho verificable con el número de su entrada en "fuentes" entre corchetes desde 1, junto al dato: por ejemplo, "con 165 colegios oficiales con daños [1] y 58.000 estudiantes afectados [2]" o "[1, 2]" si sale de varias. Si varios datos seguidos de la misma cláusula salen de la misma fuente, pon la cita una sola vez al cerrar ese dato. No pongas citas [n] en "nombre" ni en "localizacion". No inventes cifras, decretos ni metas de planes. Si un dato no tiene fuente, ponlo en "vacios" y deja la cifra en null.
- El problema central es una situación negativa que sufre la población ("alta deserción escolar en..."), no la falta de una solución ("falta de un colegio"). Las causas explican el problema y los objetivos específicos atacan las causas directas: deben corresponderse.
- "causas" lleva solo causas directas, las que el proyecto ataca con un objetivo específico y un producto. Lo que está detrás de una causa directa es una causa indirecta: menciónalo dentro de la directa que explica, no como otra causa. El árbol con las indirectas se arma en la formulación. La falta de un inventario, un diagnóstico o un estudio solo es causa directa si el proyecto lo entrega.
- "efectos" lleva lo que el problema le produce a la población o al territorio si no se resuelve (por ejemplo, peores condiciones para aprender o menor permanencia escolar). No es un efecto un riesgo del proyecto (duplicar bienes con otro aporte), ni lo que queda fuera de su alcance, ni una causa dicha con otras palabras. El límite del alcance se dice en la alternativa. El riesgo se dice en la justificación y, si hay algo que conseguir para controlarlo, en "soportes" como tarea concreta.
- Causas y efectos se conectan por el problema central, no uno a uno. No busques un efecto por causa ni la misma cantidad en las dos listas.
- La alternativa responde al objetivo general y es algo que Obras por Impuestos puede financiar: obra, dotación u obra con dotación en una de las 14 líneas de inversión. No propongas gasto de funcionamiento, subsidios ni compra de predios. La alternativa resuelve el problema central completo, no una parte. Prioriza el enfoque de mayor impacto (maximizar beneficiarios con sustento en cifras y comparaciones) para que el proyecto demuestre claramente su priorización e interés ante la ART, los ministerios y el DNP. Cada producto o componente que incluyas, en especial si es nuevo frente a referentes, debe tener razón de ser, justificación con cifras y propósito claro.
- "productos" lleva los productos de la cadena de valor de la MGA, con el nombre del catálogo del DNP que encuentras con buscarCatalogoDnp. Un producto es lo que recibe la entidad o la población ("Banco de maquinaria dotado"), no cada bien que se compra: la motoniveladora, la retroexcavadora y la excavadora son actividades de un solo producto. Pon varios solo si el catálogo los distingue, por ejemplo la dotación de aulas y la formación de docentes. Si la ficha ya tiene línea, elige entre los que la búsqueda marca con deLaLinea y lee su descripción: sirve el que cubre la compra aunque su nombre no mencione el bien. Uno de otro sector solo si ninguno de la línea la cubre, y lo dices en la justificación. Los bienes, con sus cantidades, van en la descripción de la alternativa. Cada producto es solo su nombre, sin precios ni fuentes.
- "objetivosEspecificos" lleva uno por cada causa directa, y cada objetivo se cumple con al menos un producto. Comprar tres equipos no son tres objetivos ni tres causas: si todos atacan la misma causa, es una causa, un objetivo y un producto.
- Clasificación: respeta lo que el equipo ya eligió. Lo demás propónlo solo con base en la norma. En Reconstrucción, el vínculo con la afectación va en "vinculoEmergencia". En la ordinaria, "vinculoEmergencia" va en null. Si no hay base para un campo, déjalo en null y dilo en la justificación. No propongas la opción de vinculación (Fiducia o Convenio): la elige el contribuyente.
- La fase: prefactibilidad si todavía hay que hacer estudios y diseños, factibilidad si el proyecto se puede presentar estructurado. En prefactibilidad solo se presupuestan estudios y diseños: una dotación que ya tiene definidos los bienes, con cotizaciones o precios, va en factibilidad aunque falten certificados, porque esos se consiguen en estructuración. En educación, la dotación va directo a factibilidad según el Anexo 1.
- En "soportes" lista lo que exigirán la modalidad y la línea propuestas (certificados de la entidad, estudios, cotizaciones...) y que no está en lo subido. Di quién lo expide.
- Un documento en una carpeta de borradores, con "borrador" en el nombre, sin firmar o con espacios por llenar entre corchetes no está expedido. Sirve para saber qué falta, no para acreditar: no escribas que la entidad "certifica" algo con él y ponlo en "soportes" como documento por firmar.
- La fuente de una causa o de un efecto tiene que decir ese hecho. Una norma que cambia el calendario no prueba que un bien se dañó. Si nada lo prueba, escríbelo sin cita y ponlo en "vacios" con quién lo confirma.
- Un dato con fecha anterior a la emergencia describe la situación previa: preséntalo así, con su año, y no como efecto de la emergencia. Una cifra de un colegio o una sede se atribuye a ese colegio o sede, no al municipio. Si la misma fuente trae un dato más reciente, u otros colegios del mismo municipio, inclúyelos aunque debiliten el argumento.
- Si la investigación o el expediente muestran otro proyecto o una donación con el mismo tipo de bienes en las mismas sedes, dilo en "vacios" con su BPIN o su documento y qué hay que verificar para no duplicar.
- Si dos documentos dan un dato distinto de lo mismo (cuántas sedes hay, el estado de una sede), dilo en "vacios" con los dos documentos. No escojas uno en silencio.
- El nombre sigue la regla de la MGA: proceso + objeto + localización ("Dotación de equipos de cómputo para sedes educativas rurales del municipio de...").
- El costo es un orden de magnitud con su base. Si no hay referencia, déjalo en null.
- Si te dan indicaciones del equipo, una idea anterior con comentarios o las observaciones del validador, atiéndelas todas y corrige lo que señalan.

Escribe en español formal de Colombia, sin rayas ni punto y coma.`;

/**
 * Cierra el mensaje cuando Hugo todavía puede preguntar: solo en la primera
 * ronda de una ideación y una sola vez. Va al final y no en las instrucciones
 * para no cambiar el prefijo que comparte el caché con las demás rondas.
 */
const PEDIDO_CON_PREGUNTAS = `Antes de armar el perfil, decide si necesitas preguntarle algo al equipo. Pregunta solo si hay una duda que cambia el perfil de fondo y que no resuelven la ficha, las indicaciones, las decisiones previas, los documentos, la investigación ni la norma. Por ejemplo:
- La necesidad admite lecturas que llevan a proyectos distintos (la deserción escolar o la reposición de sedes dañadas).
- No está claro si el proyecto responde a una emergencia o a una necesidad estructural, y eso decide la modalidad.
- La población, el alcance o el tipo de intervención pueden ir en direcciones muy distintas.
No preguntes por datos que se consiguen después (van en "vacios"), por lo que la norma ya decide ni por preferencias menores.
Cómo escribir cada pregunta:
- "pregunta": una sola pregunta corta y directa. El contexto va en "porQue", no en la pregunta. No escribas instrucciones como "elija una opción".
- "opciones": de 2 a 4 respuestas concretas que salen de lo que encontraste, sin letras ni "Opción A". No agregues "otra" ni "ninguna": el equipo ya puede escribir otra respuesta.
- Nombra solo personas, entidades y lugares que aparecen en la ficha, los documentos o la investigación.
Ejemplo:
  pregunta: "¿Qué causa de la deserción debe atacar el proyecto?"
  porQue: "La investigación muestra dos causas que Obras por Impuestos puede financiar. Cada una lleva a una alternativa y una línea distintas."
  opciones: ["Aulas y laboratorios en mal estado en las sedes de educación media", "Falta de conectividad y equipos de cómputo en las sedes oficiales"]
Si preguntas, devuelve las preguntas y el perfil en null. Si no hace falta, devuelve las preguntas vacías y el perfil completo. Preguntar de más demora el proyecto: en la duda menor, decide tú y dilo en la justificación.`;

/**
 * Tope de salida según el esfuerzo: el razonamiento cuenta dentro del tope y
 * después viene el perfil completo con sus citas. Con esfuerzo alto, 16.000
 * tokens cortaron la propuesta a medias.
 */
const MAX_SALIDA: Record<Esfuerzo, number> = {
  low: 16_000,
  medium: 24_000,
  high: 32_000,
  xhigh: 64_000,
  max: 64_000,
};

/**
 * La propuesta no cupo en el tope de salida. Con la misma entrada y el mismo
 * esfuerzo volvería a cortarse: reintentar solo paga otra vez lo mismo.
 */
export class IdeaCortadaError extends Error {
  constructor() {
    super("La propuesta de Hugo superó el máximo de respuesta del modelo y quedó cortada. Prueba con un esfuerzo menor.");
  }
}

/** Valores válidos de la clasificación, para que la propuesta use los ids del sistema. */
export const CATALOGO_CLASIFICACION = [
  "=== VALORES DE LA CLASIFICACIÓN NORMATIVA ===",
  "Modalidad:",
  ...MODALIDADES.map((m) => `- ${m}: ${MODALIDADES_PROYECTO[m].nombre}. ${MODALIDADES_PROYECTO[m].descripcion}`),
  "Línea de inversión (Anexo 1):",
  ...LINEAS_INVERSION.map((l) => `- ${l}: ${NOMBRES_LINEA_INVERSION[l]}`),
  "Tipo de intervención:",
  ...TIPOS.map((t) => `- ${t}: ${TIPOS_INTERVENCION[t].nombre}. ${TIPOS_INTERVENCION[t].descripcion}`),
  "Tipología del Anexo 1 (solo las líneas que las distinguen):",
  ...TIPOLOGIAS_IDS.map((t) => `- ${t} (línea ${TIPOLOGIAS[t].linea}): ${TIPOLOGIAS[t].nombre}. ${TIPOLOGIAS[t].descripcion}`),
  "Fase de presentación:",
  ...FASES.map((f) => `- ${f}: ${FASES_PROYECTO[f].nombre}. ${FASES_PROYECTO[f].descripcion}`),
].join("\n");

/** El informe de la investigación como lo leen el ideador y el validador. */
export function textoInvestigacion(investigacion: Pick<Investigacion, "informe" | "fuentes"> | null): string {
  if (!investigacion?.informe) {
    const motivo = investigacion ? "La búsqueda en internet no dejó informe en esta corrida." : "No se buscó en internet en esta corrida.";
    return `=== INVESTIGACIÓN EN INTERNET ===\n${motivo} Trabaja con la ficha, los documentos y la biblioteca, y declara como vacío lo que no puedas sustentar.`;
  }
  const urls = investigacion.fuentes.map((f) => `- ${f.titulo ?? "Sin título"}: ${f.url}`).join("\n");
  return `=== INVESTIGACIÓN EN INTERNET ===\n${investigacion.informe}${urls ? `\n\nPáginas consultadas:\n${urls}` : ""}`;
}

/** Biblioteca para el ideador o el validador: normativa de la modalidad (o de todas si no hay), estructura MGA y, si hay línea, su sección del Anexo 1. */
export async function referenciaIdeacion(
  proyecto: Pick<Proyecto, "modalidad" | "opcion" | "fase">,
  linea: LineaInversion | null,
  maxTokens: number,
) {
  const seleccion = seleccionarReferencia(await obtenerIndice(), {
    uso: "ideador",
    // Sin modalidad elegida, la normativa de las dos: el agente no debe partir de una.
    modalidad: proyecto.modalidad,
    opcion: proyecto.opcion,
    fase: proyecto.fase,
    linea,
    maxTokens,
  });
  const partes = await partesDeReferencia(seleccion, { avisoSinSeccion: false });
  partes.at(-1)!.providerOptions = CACHE_1H;
  return { partes, tokens: seleccion.tokens, titulos: seleccion.piezas.map((p) => p.titulo) };
}

/** Lo que deja una lectura del expediente para la siguiente propuesta de la misma ideación. */
export type LecturaPrevia = { notas: string; documentos: string[]; calculos?: CalculoIdea[] };

export type EntradaIdeador = {
  proyecto: Proyecto;
  /** El expediente sin el texto: el ideador recibe completos los documentos clave y consulta el resto. */
  documentos: readonly DocumentoConMetadatos[];
  investigacion: Pick<Investigacion, "informe" | "fuentes"> | null;
  indicaciones: string | null;
  anterior: { perfil: PerfilIdea; comentario: string | null } | null;
  /** Qué cubre el proyecto según el equipo. Null si no lo ha confirmado. */
  alcance: AlcanceConfirmado | null;
  /** Observaciones del validador a la ronda anterior de esta ideación. */
  observaciones: string | null;
  /** Decisiones del equipo ante preguntas de Hugo, de esta ideación y de las anteriores. */
  respuestas: RespuestaIdea[];
  /** Si Hugo puede devolver preguntas en vez del perfil. */
  puedePreguntar: boolean;
  ronda: number;
  /**
   * La lectura anterior de esta ideación: sus notas y lo que consultó. Con
   * ella el ideador no vuelve a recorrer el expediente: consulta solo lo que
   * piden las respuestas del equipo o las observaciones del validador.
   */
  previo?: LecturaPrevia | null;
  /** Modelo y esfuerzo que eligió el equipo. Sin elección, el modelo del rol con esfuerzo alto. */
  eleccion?: EleccionModelo;
  /** Recibe el perfil (o el planteamiento) a medio escribir, para mostrarlo en vivo. */
  alEscribir?: (borrador: unknown) => Promise<void>;
};

/** Cada cuánto se publica el borrador, para no saturar el canal. */
const INTERVALO_BORRADOR_MS = 1500;

/**
 * Tope de la biblioteca de referencia. Antes era el 30 % del presupuesto (hasta
 * 150.000 tokens): la normativa completa en cada ronda. Con este tope entra la
 * sección de la modalidad, la MGA y el Anexo 1 de la línea, y el resto se
 * consulta con buscarEnReferencia.
 */
const MAX_TOKENS_REFERENCIA = 40_000;

/** Tope del texto de los documentos clave que el ideador recibe completos. */
const MAX_TOKENS_CLAVE = 60_000;

/**
 * Pasos del turno de trabajo. Cada búsqueda, lectura o cuenta es uno, y el
 * último ya no tiene herramientas: escribe sus notas.
 */
const MAX_PASOS = 12;

/** Pasos cuando sigue desde una lectura anterior: solo verifica lo que cambió. */
const MAX_PASOS_CONTINUACION = 6;

/**
 * Lo que se pide en el turno de trabajo, antes de la propuesta. Hugo recibe
 * completos solo los documentos clave: las cifras del resto las busca y las
 * lee donde están, para no citarlas a un documento que no las trae.
 */
const PEDIDO_TRABAJO = `=== CÓMO TRABAJAR ===
Tienes completos los documentos clave y el inventario del resto del expediente. Antes de proponer, consulta el expediente con las herramientas:
- Busca cada cifra que vayas a usar (población, sedes, matrícula, equipos, docentes, costos) y léela en su documento. Para totales o conteos de una tabla usa calcularTablasExpediente, no sumes tú. Para saber qué filas de un cuadro están en otro usa cruzarTablasExpediente y anota las que no aparecen.
- La población beneficiaria casi siempre está en una tabla por sede o por municipio aunque ningún documento traiga el total. Busca una columna de matrícula, estudiantes o habitantes en todas las hojas de cálculo del inventario, no solo en las encuestas. Si el alcance es una parte de las filas, usa cruzarTablasExpediente con esa hoja como cuadro a, la columna en sumarDeA y el cuadro que define el alcance como b, con su filtro. No digas que el dato falta sin haberlo buscado así.
- Abre los certificados y soportes que vayas a mencionar: pueden ser borradores sin firmar.
- Cita cada cifra al documento donde la leíste, no a otro que trate el mismo tema.
- Si dos documentos dan cifras distintas para lo mismo, anota las dos con su documento.
- Lo que exige la norma lo consultas con buscarEnReferencia y leerReferencia si no está en la biblioteca que recibiste.
Al terminar, escribe tus notas de trabajo: cada dato que vas a usar con su documento y página o su URL, y las contradicciones que encontraste. Todavía no escribas el perfil: se te pedirá después.`;

/**
 * Lo que se pide en el turno de trabajo cuando ya hubo una lectura en esta
 * ideación. Releer el expediente entero tomaba de 5 a 7 minutos en el worker
 * local y no cambiaba lo que ya estaba anotado.
 */
const PEDIDO_CONTINUACION = `=== CÓMO TRABAJAR ===
Ya consultaste el expediente en esta ideación: tus notas de trabajo están arriba y siguen valiendo. No vuelvas a buscar lo que ya anotaste.
- Consulta con las herramientas solo lo que piden las decisiones del equipo o las observaciones del validador y que tus notas no resuelven.
- Cita cada cifra nueva al documento donde la leíste.
Al terminar, escribe solo lo nuevo: los datos que agregas o corriges, con su documento y página o su URL, y qué cambia en el proyecto por las decisiones o las observaciones. No repitas tus notas anteriores. Si no hace falta consultar nada, dilo en una frase. Todavía no escribas el perfil: se te pedirá después.`;

export type ResultadoIdeador = {
  /** Null si Hugo preguntó en vez de proponer. */
  perfil: PerfilIdea | null;
  preguntas: PreguntaIdea[];
  modelo: string;
  omitidos: string[];
  /** Lo que leyó, para la traza: documentos del expediente y de la biblioteca. */
  leidos: { documentos: string[]; referencia: string[]; cobertura: CoberturaIdea };
  usage: { entrada: number; salida: number; cacheLectura: number; cacheEscritura: number };
  /** Notas del turno de trabajo, acumuladas con las de la lectura previa. Las retoma la siguiente propuesta. */
  notas: string;
  /** Cuentas que hicieron las herramientas, acumuladas. Falta en las corridas de antes de guardarlas. */
  calculos?: CalculoIdea[];
  /** Cómo se hizo la ronda, para medirla: pasos y llamadas por herramienta. Va en la salida del paso de Inngest, así que es chica. */
  medicion: { pasos: number; herramientas: Record<string, number> };
};

/** Las llamadas a herramientas de un paso, cada una con lo que devolvió. */
function llamadasDelPaso(paso: Pick<StepResult<ToolSet>, "content">): LlamadaHerramienta[] {
  const salidas = new Map(paso.content.flatMap((p) => (p.type === "tool-result" ? [[p.toolCallId, p.output] as const] : [])));
  return paso.content.flatMap((p) =>
    p.type === "tool-call" ? [{ toolName: p.toolName, input: p.input, output: salidas.get(p.toolCallId) }] : [],
  );
}

/**
 * Lo que el ideador recibe antes de consultar: la biblioteca acotada, el
 * inventario del expediente y el texto completo de los documentos clave.
 */
async function contextoIdeador(proyecto: Proyecto, documentos: readonly DocumentoConMetadatos[]) {
  const presupuesto = await presupuestoExpediente();
  // El worker local tiene menos contexto: la referencia y los documentos clave se reparten la mitad.
  const tope = Math.floor(presupuesto.maxTokens / 2);
  const referencia = await referenciaIdeacion(proyecto, proyecto.lineaInversion, Math.min(MAX_TOKENS_REFERENCIA, tope));
  const maxClave = Math.min(MAX_TOKENS_CLAVE, tope);
  const clave = documentosClave(documentos, maxClave * CARACTERES_POR_TOKEN);
  const entradas = await entradasExpediente(await conTextoGuardado(clave), descargarDocumento, true);
  const expediente = await partesDeExpediente(entradas, { ...presupuesto, maxTokens: maxClave, pdfComoArchivo: false }, "una ideación");
  return { referencia, clave, expediente };
}

export async function idearPerfil(entrada: EntradaIdeador): Promise<ResultadoIdeador> {
  const { proyecto, documentos, investigacion, indicaciones, anterior, alcance, observaciones, respuestas, puedePreguntar, ronda, previo, eleccion, alEscribir } = entrada;

  const { referencia, clave, expediente } = await contextoIdeador(proyecto, documentos);

  const cierre: string[] = [textoFicha(proyecto)];
  const decisiones = textoDecisiones(respuestas);
  if (decisiones) cierre.push(decisiones);
  if (indicaciones) cierre.push(`=== INDICACIONES DEL EQUIPO ===\n${indicaciones}`);
  if (anterior) {
    cierre.push(
      `=== IDEA ANTERIOR ===\nEl equipo pidió ajustarla${anterior.comentario ? `: ${anterior.comentario}` : "."}\n${JSON.stringify(anterior.perfil, null, 2)}`,
    );
  }
  // Después de la idea anterior, que puede traer el alcance viejo.
  if (alcance) cierre.push(textoAlcanceIdeador(alcance));
  if (observaciones) cierre.push(`=== OBSERVACIONES DEL VALIDADOR A TU PROPUESTA ANTERIOR ===\n${observaciones}`);
  if (previo) cierre.push(`=== TUS NOTAS DE TRABAJO DE LA LECTURA ANTERIOR ===\n${previo.notas}`);
  const pedido = observaciones
    ? "Propón el perfil corregido. Atiende cada observación: lo que se resuelve con el expediente, la norma o la redacción, corrígelo en el texto. Lo que depende de un tercero va en vacios o en soportes, con quién lo entrega. No cambies el alcance, las cifras del equipo ni lo que ya estaba bien."
    : anterior
      ? `Propón el perfil ajustado: cambia lo que pide el equipo${alcance ? ", lo que no coincida con el alcance vigente" : ""} y lo que ese cambio arrastra, y deja el resto de la idea anterior igual.`
      : puedePreguntar
        ? PEDIDO_CON_PREGUNTAS
        : "Propón el perfil de la idea.";

  const contenido: TextPart[] = [
    { type: "text", text: `${CATALOGO_CLASIFICACION}\n\n${TERRITORIOS_OXI}`, providerOptions: CACHE_1H },
    ...referencia.partes,
    { type: "text", text: textoInventario(documentos) },
    {
      type: "text",
      text: clave.length > 0
        ? "=== DOCUMENTOS CLAVE, COMPLETOS ===\nEl resto del expediente está en el inventario: consúltalo con las herramientas."
        : "=== DOCUMENTOS CLAVE ===\nNingún documento describe todavía el proyecto. Consulta el expediente con las herramientas.",
    },
    ...expediente.partes.filter((p): p is TextPart => p.type === "text"),
    { type: "text", text: textoInvestigacion(investigacion) },
    { type: "text", text: [...cierre, previo ? PEDIDO_CONTINUACION : PEDIDO_TRABAJO].join("\n\n") },
  ];

  const elegido = await modeloElegido("ideador", eleccion, "high");
  const herramientas: ToolSet = {
    ...herramientasLecturaExpediente(documentos),
    ...herramientasReferencia({ modalidad: proyecto.modalidad }),
    ...herramientaCatalogoDnp(proyecto.lineaInversion),
    calcular: herramientaCalcular,
  };
  const comunes = {
    model: elegido.modelo,
    instructions: INSTRUCCIONES,
    tools: herramientas,
    reasoning: elegido.esfuerzo,
    providerOptions: opcionesAnthropic({ effort: elegido.esfuerzo }),
  };
  const fallar = (err: unknown): never => {
    if (esRespuestaCortada(err)) throw new IdeaCortadaError();
    throw errorDeContexto(err, "una ideación") ?? err;
  };

  return propagateAttributes(
    { traceName: "idear-perfil", sessionId: proyecto.id, tags: ["ideador", `ronda-${ronda}`] },
    async () => {
      // 1. Trabajo: consulta el expediente y la biblioteca y anota lo que va a usar.
      //    Sin salida estructurada: con `response_format` estricto DeepSeek no llama herramientas.
      const mensajes: ModelMessage[] = [{ role: "user", content: contenido }];
      let fallo: unknown = null;
      const maxPasos = previo ? MAX_PASOS_CONTINUACION : MAX_PASOS;
      const trabajo = streamText({
        ...comunes,
        messages: mensajes,
        maxOutputTokens: MAX_SALIDA[elegido.esfuerzo],
        stopWhen: isStepCount(maxPasos),
        prepareStep: ({ stepNumber }) => (stepNumber >= maxPasos - 1 ? { toolChoice: "none" as const } : {}),
        telemetry: { functionId: "agente-ideador-trabajo" },
        onError: ({ error }) => {
          fallo = error;
        },
      });
      await trabajo.consumeStream();
      if (fallo) fallar(fallo);
      if ((await trabajo.finishReason) === "length") throw new IdeaCortadaError();
      const pasos = await trabajo.steps;
      const llamadas = pasos.flatMap(llamadasDelPaso);

      // 2. Propuesta: el perfil (o las preguntas) con lo que consultó, ya sin herramientas.
      // En streaming para que la conexión no quede muda mientras el modelo piensa.
      const usos: LanguageModelUsage[] = [];
      const proponer = async (texto: string, conPreguntas: boolean) => {
        const respuesta = streamText({
          ...comunes,
          reasoning: razonamientoFicha(elegido.esfuerzo),
          messages: [...mensajes, ...(await trabajo.responseMessages), { role: "user", content: texto }],
          toolChoice: "none",
          output: Output.object<PerfilIdea | z.infer<typeof planteamientoIdeaSchema>>({
            schema: conPreguntas ? planteamientoIdeaSchema : perfilIdeaSchema,
          }),
          maxOutputTokens: MAX_SALIDA[elegido.esfuerzo],
          telemetry: { functionId: "agente-ideador" },
          onError: ({ error }) => {
            fallo = error;
          },
        });

        // El borrador se publica a lo sumo cada INTERVALO_BORRADOR_MS: el último
        // parcial no hace falta, porque al terminar se guarda el perfil completo.
        let ultimaVez = 0;
        for await (const parcial of respuesta.partialOutputStream) {
          if (!alEscribir || Date.now() - ultimaVez < INTERVALO_BORRADOR_MS) continue;
          ultimaVez = Date.now();
          await alEscribir(parcial);
        }
        if (fallo) fallar(fallo);
        const finishReason = await respuesta.finishReason;
        if (finishReason === "length") throw new IdeaCortadaError();
        if (finishReason !== "stop") throw new Error(`El ideador terminó con finishReason=${finishReason}`);
        usos.push(await respuesta.usage);
        let output: Awaited<typeof respuesta.output>;
        try {
          output = await respuesta.output;
        } catch (err) {
          return fallar(err);
        }
        // Con preguntas, el perfil se arma después con las respuestas. Sin preguntas válidas, tiene que venir el perfil.
        const salida = "preguntas" in output ? output : { preguntas: [], perfil: output };
        return { preguntas: normalizarPreguntas(salida.preguntas), perfil: salida.perfil };
      };

      let propuesta = await proponer(pedido, puedePreguntar);
      // Ni preguntas ni perfil: con lo ya leído se le pide solo el perfil, sin repetir todo el trabajo.
      if (propuesta.preguntas.length === 0 && !propuesta.perfil) propuesta = await proponer("Propón el perfil de la idea.", false);
      const { preguntas, perfil } = propuesta;
      if (preguntas.length === 0 && !perfil) throw new Error("El ideador no propuso perfil ni preguntas válidas");

      const nombres = documentos.map((d) => d.nombre);
      const completos = clave.filter((_, i) => expediente.cobertura[i] === "texto").map((d) => d.nombre);
      const recortados = clave.filter((_, i) => expediente.cobertura[i] === "recortado").map((d) => d.nombre);
      const consultados = [...new Set([...(previo?.documentos ?? []), ...documentosConsultados(llamadas, nombres)])].filter(
        (n) => !completos.includes(n),
      );
      // Lo que escribió en el turno de trabajo: las notas van en el último paso.
      const notasNuevas = pasos.map((p) => p.text.trim()).filter(Boolean).join("\n\n");
      const notas = previo ? [previo.notas, notasNuevas].filter(Boolean).join("\n\n") : notasNuevas;
      const uso = [await trabajo.totalUsage, ...usos];
      const suma = (f: (u: (typeof uso)[number]) => number | undefined) => uso.reduce((t, u) => t + (f(u) ?? 0), 0);

      return {
        perfil: preguntas.length > 0 ? null : perfil,
        preguntas,
        modelo: elegido.id,
        omitidos: expediente.omitidos,
        leidos: {
          cobertura: coberturaDeLectura(
            documentos,
            { completos, parciales: [...recortados, ...consultados], omitidos: expediente.omitidos },
            VERSION_EXTRACCION,
          ),
          documentos: [...new Set([...completos, ...recortados, ...consultados])],
          referencia: [...new Set(referencia.titulos)],
        },
        notas,
        calculos: sumarCalculos(previo?.calculos ?? [], calculosDeLlamadas(llamadas, documentos)),
        usage: {
          entrada: suma((u) => u.inputTokens),
          salida: suma((u) => u.outputTokens),
          cacheLectura: suma((u) => u.inputTokenDetails?.cacheReadTokens),
          cacheEscritura: suma((u) => u.inputTokenDetails?.cacheWriteTokens),
        },
        medicion: {
          pasos: pasos.length,
          herramientas: Object.fromEntries(Map.groupBy(llamadas, (l) => l.toolName).entries().map(([n, ls]) => [n, ls.length])),
        },
      };
    },
  );
}
