import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { Output, streamText, type TextPart } from "ai";
import type { z } from "zod";
import type { CoberturaIdea, LineaInversion, PerfilIdea, PreguntaIdea, Proyecto, RespuestaIdea } from "@/db/schema";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { partesDeReferencia, seleccionarReferencia } from "@/features/referencia/server/referencia";
import { FASES, FASES_PROYECTO } from "@/features/catalogos/fases";
import { LINEAS_INVERSION, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { TIPOLOGIAS, TIPOLOGIAS_IDS } from "@/features/catalogos/tipologias";
import { TIPOS, TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { CACHE, CACHE_1H, opcionesAnthropic, presupuestoExpediente } from "@/lib/ai/models";
import { errorDeContexto, partesDeExpediente, type DocumentoEntrada } from "@/lib/ai/partes-documento";
import { esRespuestaCortada } from "@/lib/ai/respuesta-cortada";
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
- El problema central parte de la necesidad de la ficha, de las indicaciones y de las decisiones del equipo. Puedes precisarlo con la evidencia, pero no lo cambies por otro problema para que encaje en una modalidad, en una emergencia o en lo que encontró la investigación. Si la evidencia apunta a otro problema, dilo en "vacios" o pregunta.
- Obras por Impuestos solo financia obra y dotación. Si la necesidad del equipo tiene causas que no se atienden así (pedagógicas, socioeconómicas, de funcionamiento), el problema central es la parte de la necesidad que la obra o la dotación resuelve, nombrada junto con la necesidad del equipo ("deterioro de las sedes de educación media que favorece la deserción escolar en..."), y la necesidad completa queda entre los efectos. Así el objetivo general es ese problema en positivo y la alternativa lo resuelve entero. Eso es precisar el problema, no cambiarlo: dilo en el resumen.
- El nombre, el resumen, el problema, los objetivos y la alternativa cuentan la misma versión del proyecto. Si corriges el problema, reescribe todos.

La modalidad sale del proyecto, no al revés:
- Hay dos modalidades y ninguna va por defecto. Obras por Impuestos para la Reconstrucción solo aplica si la necesidad es consecuencia directa de una emergencia con afectación registrada por la UNGRD en ese territorio y el proyecto la repara o la repone. Una necesidad estructural (deserción, cobertura, calidad, rezago de infraestructura) no se vuelve de Reconstrucción porque el territorio haya tenido una emergencia.
- La modalidad ordinaria aplica en municipios ZOMAC o PDET y en los territorios que habilita la norma. Si un municipio es ZOMAC o PDET lo dice solo la tabla ZOMAC y PDET que recibes, nunca tu memoria ni otra fuente. Si el territorio no está en la tabla, dilo en la justificación y en "vacios": su elegibilidad queda por sustentar con el Anexo 3 del Manual Operativo.
- Si el equipo ya eligió la modalidad, respétala y señala en la justificación lo que falta para sustentarla. Si no la eligió, propón la que corresponda con la evidencia o déjala en null y explica por qué en la justificación.

Cómo trabajar:
- Usa la investigación en internet, los documentos que subió el equipo y la biblioteca de referencia. Cada cifra o hecho verificable lleva su fuente en "fuentes": la URL exacta de la investigación o el nombre exacto del documento. En los textos del perfil (resumen, problema, causas, efectos, objetivoGeneral, objetivosEspecificos, alternativa, productos, poblacion.descripcion, vinculoEmergencia, alineacion.como, costoEstimado.base y clasificacion.justificacion) marca cada cifra, porcentaje, fecha, norma o hecho verificable con el número de su entrada en "fuentes" entre corchetes desde 1, junto al dato: por ejemplo, "con 165 colegios oficiales con daños [1] y 58.000 estudiantes afectados [2]" o "[1, 2]" si sale de varias. Si varios datos seguidos de la misma cláusula salen de la misma fuente, pon la cita una sola vez al cerrar ese dato. No pongas citas [n] en "nombre" ni en "localizacion". No inventes cifras, decretos ni metas de planes. Si un dato no tiene fuente, ponlo en "vacios" y deja la cifra en null.
- El problema central es una situación negativa que sufre la población ("alta deserción escolar en..."), no la falta de una solución ("falta de un colegio"). Las causas explican el problema y los objetivos específicos atacan las causas directas: deben corresponderse.
- La alternativa responde al objetivo general y es algo que Obras por Impuestos puede financiar: obra, dotación u obra con dotación en una de las 14 líneas de inversión. No propongas gasto de funcionamiento, subsidios ni compra de predios. La alternativa resuelve el problema central completo, no una parte.
- Clasificación: respeta lo que el equipo ya eligió. Lo demás propónlo solo con base en la norma. En Reconstrucción, el vínculo con la afectación va en "vinculoEmergencia". En la ordinaria, "vinculoEmergencia" va en null. Si no hay base para un campo, déjalo en null y dilo en la justificación. No propongas la opción de vinculación (Fiducia o Convenio): la elige el contribuyente.
- La fase: prefactibilidad si todavía hay que hacer estudios y diseños, factibilidad si el proyecto se puede presentar estructurado. En educación, la dotación va directo a factibilidad según el Anexo 1.
- En "soportes" lista lo que exigirán la modalidad y la línea propuestas (certificados de la entidad, estudios, cotizaciones...) y que no está en lo subido. Di quién lo expide.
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
const CATALOGO_CLASIFICACION = [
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

export type EntradaIdeador = {
  proyecto: Proyecto;
  documentos: DocumentoEntrada[];
  parciales?: boolean[];
  copias?: CoberturaIdea["copias"];
  investigacion: Pick<Investigacion, "informe" | "fuentes"> | null;
  indicaciones: string | null;
  anterior: { perfil: PerfilIdea; comentario: string | null } | null;
  /** Observaciones del validador a la ronda anterior de esta ideación. */
  observaciones: string | null;
  /** Decisiones del equipo ante preguntas de Hugo, de esta ideación y de las anteriores. */
  respuestas: RespuestaIdea[];
  /** Si Hugo puede devolver preguntas en vez del perfil. */
  puedePreguntar: boolean;
  ronda: number;
  /** Modelo y esfuerzo que eligió el equipo. Sin elección, el modelo del rol con esfuerzo alto. */
  eleccion?: EleccionModelo;
  /** Recibe el perfil (o el planteamiento) a medio escribir, para mostrarlo en vivo. */
  alEscribir?: (borrador: unknown) => Promise<void>;
};

/** Cada cuánto se publica el borrador, para no saturar el canal. */
const INTERVALO_BORRADOR_MS = 1500;

export type ResultadoIdeador = {
  /** Null si Hugo preguntó en vez de proponer. */
  perfil: PerfilIdea | null;
  preguntas: PreguntaIdea[];
  modelo: string;
  omitidos: string[];
  /** Lo que leyó, para la traza: documentos del expediente y de la biblioteca. */
  leidos: { documentos: string[]; referencia: string[]; cobertura: CoberturaIdea };
  usage: { entrada: number; salida: number; cacheLectura: number; cacheEscritura: number };
};

export async function contextoIdeador(proyecto: Proyecto) {
  // La referencia ocupa hasta el 30 % del presupuesto y lo subido el resto.
  const presupuesto = await presupuestoExpediente();
  const referencia = await referenciaIdeacion(proyecto, proyecto.lineaInversion, Math.floor(presupuesto.maxTokens * 0.3));

  return { referencia, presupuesto: { ...presupuesto, maxTokens: presupuesto.maxTokens - referencia.tokens } };
}

export async function idearPerfil(entrada: EntradaIdeador): Promise<ResultadoIdeador> {
  const { proyecto, documentos, investigacion, indicaciones, anterior, observaciones, respuestas, puedePreguntar, ronda, eleccion, alEscribir } = entrada;

  const { referencia, presupuesto } = await contextoIdeador(proyecto);
  const { partes: partesDocumentos, omitidos, cobertura } = await partesDeExpediente(
    documentos, presupuesto, "una ideación",
  );
  const detalle: CoberturaIdea = { completos: [], parciales: [], sinTexto: [], biblioteca: [], copias: entrada.copias ?? [] };
  cobertura.forEach((modo, i) => {
    const nombre = documentos[i].nombre;
    if (modo === "referencia") detalle.biblioteca.push(nombre);
    else if (modo === "sin_texto") detalle.sinTexto.push(nombre);
    else if (modo === "recortado" || (modo === "texto" && entrada.parciales?.[i])) detalle.parciales.push(nombre);
    else if (modo === "texto" || modo === "archivo") detalle.completos.push(nombre);
  });
  // La segunda ronda relee lo mismo desde el caché.
  const ultima = partesDocumentos.at(-1);
  if (ultima) ultima.providerOptions = CACHE;

  const cierre: string[] = [textoFicha(proyecto)];
  const decisiones = textoDecisiones(respuestas);
  if (decisiones) cierre.push(decisiones);
  if (indicaciones) cierre.push(`=== INDICACIONES DEL EQUIPO ===\n${indicaciones}`);
  if (anterior) {
    cierre.push(
      `=== IDEA ANTERIOR ===\nEl equipo pidió ajustarla${anterior.comentario ? `: ${anterior.comentario}` : "."}\n${JSON.stringify(anterior.perfil, null, 2)}`,
    );
  }
  if (observaciones) cierre.push(`=== OBSERVACIONES DEL VALIDADOR A TU PROPUESTA ANTERIOR ===\n${observaciones}`);
  cierre.push(
    observaciones
      ? "Propón el perfil corregido."
      : anterior
        ? "Propón el perfil ajustado: cambia lo que pide el equipo y lo que ese cambio arrastra, y deja el resto de la idea anterior igual."
      : puedePreguntar
        ? PEDIDO_CON_PREGUNTAS
        : "Propón el perfil de la idea.",
  );

  const contenido: TextPart[] = [
    { type: "text", text: `${CATALOGO_CLASIFICACION}\n\n${TERRITORIOS_OXI}`, providerOptions: CACHE_1H },
    ...referencia.partes,
    {
      type: "text",
      text:
        documentos.length > 0
          ? "=== DOCUMENTOS QUE SUBIÓ EL EQUIPO ==="
          : "=== DOCUMENTOS QUE SUBIÓ EL EQUIPO ===\nTodavía no hay documentos.",
    },
  ];

  const elegido = await modeloElegido("ideador", eleccion, "high");
  const idModelo = elegido.id;

  return propagateAttributes(
    { traceName: "idear-perfil", sessionId: proyecto.id, tags: ["ideador", `ronda-${ronda}`] },
    async () => {
      // En streaming para que la conexión no quede muda mientras el modelo piensa:
      // sin cabeceras ni datos por minutos, el fetch corta y la ideación se pierde.
      let fallo: unknown = null;
      const respuesta = streamText({
        model: elegido.modelo,
        instructions: INSTRUCCIONES,
        messages: [
          {
            role: "user",
            content: [
              ...contenido,
              ...partesDocumentos,
              { type: "text", text: textoInvestigacion(investigacion) },
              { type: "text", text: cierre.join("\n\n") },
            ],
          },
        ],
        output: Output.object<PerfilIdea | z.infer<typeof planteamientoIdeaSchema>>({
          schema: puedePreguntar ? planteamientoIdeaSchema : perfilIdeaSchema,
        }),
        maxOutputTokens: MAX_SALIDA[elegido.esfuerzo],
        reasoning: elegido.esfuerzo,
        providerOptions: opcionesAnthropic({ effort: elegido.esfuerzo }),
        telemetry: { functionId: "agente-ideador" },
        onError: ({ error }) => {
          fallo = error;
        },
      });
      const fallar = (err: unknown): never => {
        if (esRespuestaCortada(err)) throw new IdeaCortadaError();
        throw errorDeContexto(err, "una ideación") ?? err;
      };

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
      let output: Awaited<typeof respuesta.output>;
      try {
        output = await respuesta.output;
      } catch (err) {
        return fallar(err);
      }
      const resultado = { output, totalUsage: await respuesta.usage };

      // Con preguntas, el perfil se arma después con las respuestas. Sin preguntas válidas, tiene que venir el perfil.
      const salida = "preguntas" in resultado.output ? resultado.output : { preguntas: [], perfil: resultado.output };
      const preguntas = normalizarPreguntas(salida.preguntas);
      if (preguntas.length === 0 && !salida.perfil) throw new Error("El ideador no propuso perfil ni preguntas válidas");

      return {
        perfil: preguntas.length > 0 ? null : salida.perfil,
        preguntas,
        modelo: idModelo,
        omitidos,
        leidos: {
          cobertura: detalle,
          documentos: documentos.filter((_, i) => ["texto", "archivo", "recortado"].includes(cobertura[i])).map((d) => d.nombre),
          referencia: [...new Set(referencia.titulos)],
        },
        usage: {
          entrada: resultado.totalUsage.inputTokens ?? 0,
          salida: resultado.totalUsage.outputTokens ?? 0,
          cacheLectura: resultado.totalUsage.inputTokenDetails?.cacheReadTokens ?? 0,
          cacheEscritura: resultado.totalUsage.inputTokenDetails?.cacheWriteTokens ?? 0,
        },
      };
    },
  );
}
