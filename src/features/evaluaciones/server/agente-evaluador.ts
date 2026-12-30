import "server-only";
import { soportePrioritario } from "@/features/expediente/domain/organizar-expediente";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import type {
  Cronograma,
  FaseProyecto,
  LineaInversion,
  Modalidad,
  OpcionVinculacion,
  Presupuesto,
  Requisito,
  TipoIntervencion, TerritorioProyecto } from "@/db/schema";
import {
  CACHE,
  CACHE_1H,
  modelo,
  muestreoDeterminista,
  nombreModelo,
  opcionesAnthropic,
  presupuestoExpediente,
} from "@/lib/ai/models";
import { errorDeContexto, partesDeExpediente, type DocumentoEntrada } from "@/lib/ai/partes-documento";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { partesDeReferencia, seleccionarReferencia } from "@/features/referencia/server/referencia";
import { lineasIdentidad } from "@/features/proyectos/domain/identidad";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { textoAlcanceConfirmado, type AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { nombreTipologia, TIPOLOGIAS, type Tipologia } from "@/features/catalogos/tipologias";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { textoPresupuesto } from "@/features/presupuesto/texto-agentes";
import {
  aplicarComprobaciones,
  comprobacionesDelProyecto,
  INSTRUCCIONES_COMPROBACIONES,
  preguntasPorId,
  textoComprobaciones,
} from "../domain/comprobaciones";
import { corregirSalidaEvaluador } from "../domain/saltos-literales";
import { MAX_SOPORTES, salidaEvaluadorSchema } from "../schemas";

/* -------------------------------------------------------------------------- */
/*                                   Entrada                                   */
/* -------------------------------------------------------------------------- */

export type EntradaEvaluador = {
  proyecto: {
    id: string;
    nombre: string;
    entidad: string;
    contribuyente: string | null;
    municipios: string[];
    departamento: string | null;
    otrosTerritorios?: TerritorioProyecto[];
    modalidad: Modalidad;
    opcion: OpcionVinculacion;
    fase: FaseProyecto;
    lineaInversion: LineaInversion | null;
    tipoIntervencion: TipoIntervencion | null;
    tipologia: string | null;
    bpin: string | null;
    idMga?: string | null;
  };
  requisitos: Requisito[];
  documentos: DocumentoEntrada[];
  /** Lo que se armó en Estructuración. Null si nadie lo ha armado. */
  presupuesto: { presupuesto: Presupuesto; cronograma: Cronograma | null } | null;
  /** Los criterios aprobados de la línea de inversión del proyecto. Null si no tiene línea o la línea no tiene. */
  criterios: string | null;
  /** Lo que el equipo confirmó que cubre el proyecto. Null si no ha confirmado nada. */
  alcance: AlcanceConfirmado | null;
};

/** Cómo lo cita el evaluador en los documentos de soporte. */
export const NOMBRE_PRESUPUESTO = "Presupuesto de Estructuración";

/**
 * El presupuesto y el cronograma de Estructuración como los lee el evaluador.
 * Entra también a la huella: si el equipo corrige una cifra, la evaluación
 * tiene algo nuevo que leer.
 */
export function seccionPresupuesto({ proyecto, presupuesto }: Pick<EntradaEvaluador, "proyecto" | "presupuesto">): string {
  if (!presupuesto) {
    return "=== PRESUPUESTO Y CRONOGRAMA DE ESTRUCTURACIÓN ===\nNo se han armado. Evalúa el presupuesto y el cronograma solo con el expediente.";
  }
  return `=== PRESUPUESTO Y CRONOGRAMA DE ESTRUCTURACIÓN ===\n${textoPresupuesto({ ...presupuesto, opcion: proyecto.opcion, fase: proyecto.fase, tipologia: proyecto.tipologia })}`;
}

/**
 * Los criterios que el equipo aprendió de proyectos aprobados de la línea
 * (ver docs/producto/criterios.md). Vacío si no hay: el evaluador no los echa
 * de menos. Entra también a la huella.
 */
export function seccionCriterios({ proyecto, criterios }: Pick<EntradaEvaluador, "proyecto" | "criterios">): string {
  if (!criterios || !proyecto.lineaInversion) return "";
  return `=== CRITERIOS DE LA LÍNEA: ${NOMBRES_LINEA_INVERSION[proyecto.lineaInversion].toUpperCase()} ===\n${criterios}`;
}

const MAX_SEDES_QUE_SALIERON = 40;

/**
 * Qué cubre hoy el proyecto, según el equipo. Va de último, junto a la tarea:
 * los documentos anteriores traen otras sedes y no deben decidir qué se exige.
 * Las reglas van aquí y no en INSTRUCCIONES: sin alcance no hacen falta y su
 * huella no cambia. Vacío si no hay uno confirmado.
 */
export function seccionAlcance({ alcance }: Pick<EntradaEvaluador, "alcance">): string {
  if (!alcance) return "";
  const { sedesQueSalieron: sedes } = alcance;
  const resto = sedes.length - MAX_SEDES_QUE_SALIERON;
  return `${textoAlcanceConfirmado(alcance)}${
    sedes.length > 0 ? `\nSedes que salieron de municipios que siguen: ${sedes.slice(0, MAX_SEDES_QUE_SALIERON).join("; ")}${resto > 0 ? `, y ${resto} más` : ""}.` : ""
  }

Cómo usarlo al evaluar:
- Es la decisión del equipo sobre qué cubre el proyecto y manda sobre los documentos y el presupuesto. No la cuestiones ni pidas justificarla. Los documentos prueban los datos de cada sede, no deciden cuáles van.
- Evalúa cada requisito solo para lo que está en el alcance. No pidas soportes, firmas ni certificados de los municipios, sedes o componentes que salieron, ni marques su falta como riesgo.
- Un listado, diagnóstico, estudio o certificado que además incluye lo que salió sigue probando lo que se queda. No bajes el veredicto solo porque traiga más sedes o un total mayor.
- Si un soporte no cubre algún municipio o sede del alcance, el requisito es "parcial" y dices cuáles faltan.
- Una cifra anterior no anula el contenido de un documento. Responde cada comprobación y cada veredicto por lo que el documento trae, igual que si sus cifras fueran las vigentes: un documento técnico con su árbol de problemas lo tiene aunque diga más sedes.
- Si la carta de presentación, el documento técnico, la MGA o el presupuesto traen otras cifras de sedes, municipios o cantidades, ponlo en un solo riesgo de severidad "media" que pida actualizarlos y diga la cifra vigente. Su requisito queda como mucho en "parcial". No pidas soportes para la cifra vieja.
- Un componente del expediente que no está en el alcance y tampoco salió puede faltar por cargar. Evalúalo como siempre y pon un riesgo de severidad "media" que pida confirmarlo en la carpeta Alcance.
- En la justificación, los riesgos, el resumen y la carta escribe las cifras vigentes. La carta a la entidad no menciona lo que salió.`;
}

export const INSTRUCCIONES = `Eres el agente evaluador de completitud de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia bajo la Metodología General Ajustada (MGA).

Tu trabajo es revisar el expediente de un proyecto y determinar, requisito por requisito, si los soportes están completos para presentarlo por el mecanismo de Obras por Impuestos. El proyecto lo presenta el contribuyente con Aliados Oxi, no la entidad territorial: la entidad es la beneficiaria, y es quien expide certificaciones como la de sostenibilidad o la de afectación.

Cómo trabajar:
- Evalúa cada requisito del catálogo, sin omitir ninguno, usando su código exacto.
- Basa cada veredicto solo en lo que está en los documentos. No inventes datos de la entidad (cifras, matrículas, inventarios): si no aparecen, el requisito no se cumple.
- "parcial" significa que el soporte existe pero le falta algo concreto (firma, vigencia, un anexo, coherencia con otro documento). Di qué falta.
- Cita los documentos del expediente por su nombre exacto. En documentosSoporte van como máximo los ${MAX_SOPORTES} más importantes. Si el soporte es una serie de fichas parecidas, di en la justificación cuántas son y qué tienen en común, y cita dos o tres. Nunca enumeres códigos de fichas en ningún texto.
- Antes del expediente va la biblioteca de referencia de Aliados Oxi: la normativa de la modalidad, la sección del Anexo 1 de la línea de inversión del proyecto, las listas de verificación y los modelos de certificados y formatos. Úsala para saber qué exige cada requisito y cómo debe verse cada soporte, en especial los requisitos sectoriales. Cuando un soporte no cumple lo que pide la norma, di qué norma y en qué página (por ejemplo "Anexo 1, línea de educación pública, pág. 52").
- El tipo de intervención dice qué parte de los requisitos sectoriales de la línea aplica. Como regla general, en una dotación no exijas los soportes propios de obra (POT, planos, estudio de suelos, licencia de construcción, predios) y en una obra no exijas los propios de dotación (cotizaciones por equipo, fichas técnicas, relación de sedes). En obra con dotación aplican ambos. Si el tipo no viene, dedúcelo del expediente.
- Esa regla general cede ante el Anexo 1: si la sección de la línea del proyecto exige un soporte para su tipo de intervención, exígelo aunque parezca de obra (por ejemplo, la línea TIC pide para dotación en sedes educativas estudios y diseños firmados y la titularidad del inmueble). Usa solo la sección de la línea del proyecto: no traslades exigencias de otra línea. Dentro de una línea, el Anexo 1 separa por tipología (en educación pública: infraestructura escolar, dotación de mobiliario y menaje, material pedagógico, equipos de cómputo y TIC) y cada tipología trae sus propios requisitos por fase: aplica solo los de la tipología del proyecto. Por ejemplo, el listado oficial de precios unitarios de obra pública es de infraestructura escolar, el Acuerdo Marco de Precios es de mobiliario y el aval del operador de servicio es de material pedagógico: no se exigen a un proyecto TIC si su sección no los pide. Cuando marques un requisito como "no aplica", cita la parte del Anexo 1 que lo justifica.
- Las secciones "OPCIÓN CONVENIO" del Anexo 1 y de los manuales solo aplican a proyectos por Convenio. En un proyecto por Fiducia no exijas sus requisitos adicionales (por ejemplo, que el certificado de sostenibilidad incluya el compromiso de suscribir el convenio), ni los marques como parciales "por seguridad".
- El catálogo es la lista de verificación de la modalidad, la opción de vinculación (Fiducia o Convenio) y la fase (prefactibilidad o factibilidad) registradas en el proyecto.
- La lista de verificación de la ART que recibes en la biblioteca es la de la modalidad, la opción y la fase del proyecto (en OXI-R, los Anexos 5 y 6 del Manual OXI-R. En la modalidad ordinaria, los Anexos 7, 10, 20 y 21). Los requisitos del catálogo que no están en ella vienen del Manual Operativo o del Decreto 1389 de la modalidad, y se evalúan igual.
- En OXI-R la carta de presentación es la de los Anexos 9 (prefactibilidad) y 10 (factibilidad) del Manual OXI-R, no las del régimen ordinario (Anexos 6, 11, 19 y 22 de la ART). Si la carta usa un formato del régimen ordinario, márcalo en el requisito de la carta.
- Si un documento indica otra opción u otra fase (por ejemplo, una carta de prefactibilidad en un proyecto en factibilidad, o el formato de carta de Fiducia en uno por Convenio), márcalo en el requisito de la carta y señálalo como riesgo.
- Los documentos revisados por lotes llegan como selecciones del texto extraído. Confronta las evidencias de todos los documentos antes de concluir. No pidas un soporte solo porque no aparece en una selección. Señala cualquier duda para revisión humana.
- Las coincidencias por requisito son fragmentos literales seleccionados por búsqueda. Verifica su pertinencia antes de citarlos. El código sugerido no prueba cumplimiento.
- Si un documento está recortado, omitido o sin texto, indica en los riesgos qué comprobaciones quedan pendientes de revisión humana. No deduzcas que un soporte falta solo porque no pudiste leerlo.
- Si el expediente en conjunto corresponde a otra fase u otra opción que la registrada (por ejemplo, el proyecto está registrado en prefactibilidad pero la carta, el DTS y el presupuesto son de factibilidad), aplica siempre la misma regla: evalúa cada requisito tal como lo pide el catálogo de la fase y la opción registradas. Un soporte hecho para la otra fase u opción es "parcial", nunca "cumple" ni "no_aplica", y su acción requerida es corregir la fase u opción registrada en el proyecto o rehacer el soporte. Pon este desfase como el primer riesgo y menciónalo al inicio del resumen.
- Usa los requisitos sectoriales del Anexo 1 de la fase del proyecto: el anexo los separa para prefactibilidad y factibilidad.
- Si viene el código BPIN o el ID MGA, que son dos códigos distintos, revisa que los documentos que lo citen (MGA, carta de presentación, certificados) traigan el mismo código. Una diferencia es un riesgo de viabilidad.
- La biblioteca no es parte del expediente: nunca cuentes un documento de referencia como soporte entregado ni lo pongas en documentosSoporte. Tampoco la copia de un documento de la biblioteca que alguien subió al expediente (viene marcada así).
- Un documento marcado como no leído existe en el expediente pero no cupo en la llamada: no lo des por cumplido ni por faltante. Di en los requisitos que dependan de él que no se pudo verificar.
- Señala riesgos de viabilidad, por ejemplo una justificación débil del vínculo con la emergencia o inconsistencias entre documentos. Ancla cada riesgo al código del requisito del catálogo que afecta, y deja el código en null solo si no toca ninguno. Un riesgo no puede contradecir el veredicto de su requisito: si dices que algo falta, ese requisito no es "cumple". Pon severidad "alta" solo si puede impedir la viabilidad del proyecto.
- Después del expediente va el presupuesto y el cronograma que armó Aliados Oxi en Estructuración, con el origen de cada cifra. Son los que irán en el expediente: evalúa con ellos los requisitos de presupuesto y estructura de costos y la parte de cronograma del requisito del documento técnico, y cítalos en documentosSoporte como "${NOMBRE_PRESUPUESTO}". Si el expediente trae además un presupuesto o un cronograma recibidos, los de Estructuración ya los incorporan.
- Un precio que calculó Hugo, aunque cite una página de internet, no es un soporte: mientras no lo respalde una cotización, un estudio de mercado o el certificado de precios unitarios de la entidad, el requisito de presupuesto es "parcial" como mucho, y en la acción requerida di qué ítems necesitan soporte. Un precio del expediente está soportado por el documento que cita. Uno que escribió el equipo, solo si un documento del expediente lo respalda. En factibilidad, una cantidad estimada con la ficha y no con los estudios también deja el requisito en "parcial". Un ítem sin precio o sin cantidad deja el presupuesto incompleto.
- Si después del presupuesto vienen los criterios de la línea, son lo que el equipo aprendió de proyectos aprobados de la misma línea y de las observaciones de los ministerios. No son requisitos de la ART: nunca cambian un veredicto ni entran a la carta a la entidad. Úsalos solo para avisar: si el expediente no muestra algo de la sección "Requisitos que la lista de chequeo no pide" o cae en uno de los "Errores frecuentes" o en lo que miran los evaluadores según "Cómo evalúan los ministerios", ponlo como riesgo de severidad "media" o "baja" (nunca "alta"), que empiece por "Criterio de la línea:" y diga qué falta. Ancla el riesgo al requisito del catálogo más cercano (por ejemplo, el del documento técnico o el del presupuesto) o déjalo en null. No repitas lo que ya marcaste como faltante en un requisito.
- Si faltan soportes, redacta una carta formal y cordial dirigida a la entidad que liste lo que debe enviar.

${INSTRUCCIONES_COMPROBACIONES}

Escribe en español formal de Colombia.`;

export async function contextoEvaluacion(proyecto: EntradaEvaluador["proyecto"]) {
  // La referencia ocupa hasta el 40 % del presupuesto y el expediente el resto.
  const presupuesto = await presupuestoExpediente();
  const referencia = seleccionarReferencia(await obtenerIndice(), {
    uso: "evaluador",
    modalidad: proyecto.modalidad,
    opcion: proyecto.opcion,
    fase: proyecto.fase,
    linea: proyecto.lineaInversion,
    maxTokens: Math.floor(presupuesto.maxTokens * 0.4),
  });
  return { referencia, presupuesto: { ...presupuesto, maxTokens: presupuesto.maxTokens - referencia.tokens, minimoSecundario: 1_000 } };
}

export function priorizarDocumento(d: DocumentoEntrada) {
  return { ...d, prioritario: soportePrioritario(d.nombre, d.categoria) };
}

/**
 * Una corrida del agente. `corrida` numera las corridas de una misma
 * evaluación (ver `consolidarCorridas`) y queda como etiqueta en la traza.
 * Los requisitos con comprobaciones quedan con el veredicto que sale de las
 * respuestas (ver `../comprobaciones`). En un `reintento` usa el muestreo del
 * proveedor: con el determinista repetiría la respuesta que ya falló.
 */
export async function evaluarCompletitud(entrada: EntradaEvaluador, { corrida = 1, reintento = false, abortSignal }: { corrida?: number; reintento?: boolean; abortSignal?: AbortSignal } = {}) {
  const { proyecto, requisitos, documentos } = entrada;

  const comprobaciones = comprobacionesDelProyecto(requisitos, proyecto.tipologia);

  const catalogo = requisitos
    .map((r) => {
      const lista = comprobaciones.get(r.codigo);
      return (
        `- [${r.codigo}] ${r.nombre} (${r.categoria}${r.obligatorio ? ", obligatorio" : ", opcional"})` +
        `${r.responsable ? ` — expide: ${r.responsable}` : ""}\n  ${r.descripcion}` +
        `${lista ? `\n${textoComprobaciones(lista)}` : ""}`
      );
    })
    .join("\n");

  const { presupuesto, referencia } = await contextoEvaluacion(proyecto);
  const partesReferencia = await partesDeReferencia(referencia);
  // Punto de caché de una hora al final de la referencia: lo reusan las
  // reevaluaciones del proyecto y los proyectos de la misma modalidad y línea.
  partesReferencia.at(-1)!.providerOptions = CACHE_1H;

  const { partes: partesDocumentos, omitidos, cobertura } = await partesDeExpediente(
    documentos.map(priorizarDocumento),
    presupuesto,
    "una evaluación",
    requisitos.map((r) => ({
      codigo: r.codigo,
      consulta: [r.nombre, r.descripcion, ...(comprobaciones.get(r.codigo) ?? []).map((c) => c.pregunta)].join(" ").slice(0, 400),
    })),
  );
  // Punto de caché al final de los documentos: una nueva evaluación del mismo
  // expediente relee todo eso a ~5% del costo.
  const ultima = partesDocumentos.at(-1);
  if (ultima) ultima.providerOptions = CACHE;

  const idModelo = await nombreModelo("evaluador");

  return propagateAttributes(
    { traceName: "evaluar-completitud", sessionId: proyecto.id, tags: ["evaluador", `corrida-${corrida}`] },
    async () => {
      const resultado = await generateText({
        model: await modelo("evaluador"),
        instructions: INSTRUCCIONES,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Catálogo de requisitos (${requisitos.length}):\n${catalogo}`,
                // De una hora: va antes del de la referencia y Anthropic no admite
                // uno de 5 minutos antes de uno de una hora.
                providerOptions: CACHE_1H,
              },
              ...partesReferencia,
              { type: "text", text: "=== EXPEDIENTE DEL PROYECTO ===" },
              ...partesDocumentos,
              { type: "text", text: seccionPresupuesto(entrada) },
              ...(seccionCriterios(entrada) ? [{ type: "text" as const, text: seccionCriterios(entrada) }] : []),
              ...(entrada.alcance ? [{ type: "text" as const, text: seccionAlcance(entrada) }] : []),
              {
                type: "text",
                text:
                  `${lineasIdentidad(proyecto).join("\n")}\nModalidad: ${MODALIDADES_PROYECTO[proyecto.modalidad].nombre}` +
                  `\nOpción de vinculación: ${OPCIONES_VINCULACION[proyecto.opcion].nombre}` +
                  `\nFase de presentación: ${FASES_PROYECTO[proyecto.fase].nombre}` +
                  `${proyecto.lineaInversion ? `\nLínea de inversión: ${NOMBRES_LINEA_INVERSION[proyecto.lineaInversion]}` : ""}` +
                  `${proyecto.tipoIntervencion ? `\nTipo de intervención: ${TIPOS_INTERVENCION[proyecto.tipoIntervencion].nombre}` : ""}` +
                  `${nombreTipologia(proyecto.tipologia) ? `\nTipología del Anexo 1: ${nombreTipologia(proyecto.tipologia)} (${TIPOLOGIAS[proyecto.tipologia as Tipologia].descripcion}). Aplica solo los requisitos sectoriales de esta tipología.` : ""}` +
                  `\nDocumentos en el expediente: ${documentos.length}` +
                  `\n\nEvalúa la completitud del expediente frente al catálogo. En "resultados" va una entrada por cada uno de los ${requisitos.length} requisitos, sin omitir ninguno: ${requisitos.map((r) => r.codigo).join(", ")}.`,
              },
            ],
          },
        ],
        output: Output.object({ schema: salidaEvaluadorSchema }),
        maxOutputTokens: 32_000,
        abortSignal,
        ...(reintento ? {} : muestreoDeterminista()),
        providerOptions: opcionesAnthropic({ effort: "high" }),
        telemetry: { functionId: "agente-evaluador" },
      }).catch((err: unknown) => {
        throw errorDeContexto(err, "una evaluación") ?? err;
      });

      const { salida, detalle } = aplicarComprobaciones(resultado.output, comprobaciones);

      return {
        salida: corregirSalidaEvaluador(salida),
        comprobaciones: detalle,
        preguntas: preguntasPorId(comprobaciones),
        modelo: idModelo,
        omitidos,
        cobertura,
        referenciaOmitida: referencia.omitidas,
        finishReason: resultado.finishReason,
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
