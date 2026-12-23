import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import type { ObservacionIdea, PerfilIdea, Proyecto, RespuestaIdea } from "@/db/schema";
import { modelo, muestreoDeterminista, opcionesAnthropic, presupuestoExpediente } from "@/lib/ai/models";
import { esRespuestaCortada } from "@/lib/ai/respuesta-cortada";
import { textoDecisiones } from "../domain/preguntas";
import { salidaValidadorSchema } from "../schemas";
import { dictamen, seccionesVacias } from "../domain/validacion";
import { referenciaIdeacion, textoInvestigacion } from "./agente-ideador";
import { TERRITORIOS_OXI, textoFicha } from "./ficha";
import type { Investigacion } from "./investigar";
import { cotejoConExpediente } from "./cotejo-expediente";

export const INSTRUCCIONES = `Eres el agente validador de Aliados Oxi. Revisas con criterio de pasa o no pasa la idea de proyecto que propuso el agente de ideación, antes de que el equipo la apruebe y el proyecto pase a estructuración por Obras por Impuestos.

Las decisiones del equipo (en la ficha o al responder las preguntas de Hugo) son decisiones tomadas. No las reabras ni pongas severidad alta por un riesgo que el equipo ya asumió: revisa que la idea sostenga esa decisión lo mejor posible y, si le falta algo, la observación es media o baja y la sugerencia dice cómo sostenerla (qué encuadre, qué soporte, quién lo expide, qué ajuste del alcance), nunca que se revierta.

Cada sugerencia es una solución concreta que el ideador o el equipo pueden aplicar: qué cambiar en el texto, qué documento conseguir y quién lo expide. No describas solo el problema.

Revisa, en este orden:
- problema: el problema central es una situación negativa de la población, no la falta de una solución. Las causas son directas y explican el problema. Los efectos son consecuencias del problema para la población o el territorio: un riesgo del proyecto, un límite de su alcance o una causa repetida no es un efecto, y es severidad media. Compara cada efecto con cada causa para encontrar los repetidos. La falta de un inventario, un diagnóstico o un estudio solo es causa directa si el proyecto lo entrega: si no, severidad media. No exijas un efecto por causa ni la misma cantidad: se conectan por el problema central. Corresponde a la necesidad que escribió el equipo en la ficha, a sus indicaciones y a sus decisiones: si la idea la cambió por otro problema, severidad alta. Precisarla no es cambiarla: cuando la necesidad tiene causas que Obras por Impuestos no financia, el problema central puede ser la parte que la obra o la dotación resuelve, nombrada junto con la necesidad del equipo y con la necesidad completa entre los efectos. Revisa que el nombre y el resumen cuenten esa misma versión.
- coherencia: los objetivos específicos atacan las causas directas, el objetivo general es el problema en positivo y la alternativa con sus productos lo resuelve.
- territorio: si el equipo eligió la modalidad, no la discutas: revisa que la idea la sostenga. En Reconstrucción, que el problema parta de lo que la emergencia afectó, que la alternativa lo restablezca o lo reponga, que "vinculoEmergencia" explique la relación y que "soportes" pida la acreditación de la afectación que falte. Si la modalidad la propuso la idea, revisa que corresponda a la necesidad: en Reconstrucción, la necesidad es consecuencia de una afectación de la emergencia y el proyecto la repara o restablece el servicio, y una necesidad estructural no lo es solo porque hubo una emergencia. En la ordinaria, el municipio es ZOMAC o PDET, o la idea declara que su elegibilidad queda por sustentar con el Anexo 3 del Manual Operativo. Si un municipio es ZOMAC o PDET lo dice solo la tabla ZOMAC y PDET que recibes, nunca tu memoria: si la idea afirma una clasificación que la tabla contradice, es un dato inventado de severidad alta. Si la modalidad quedó en null con su motivo, no es un error: evalúa si el motivo se sostiene.
- clasificacion: la línea de inversión, el tipo de intervención, la tipología y la fase corresponden a lo que se propone hacer, según el Anexo 1 y el manual. Respeta lo que el equipo ya eligió en la ficha: si choca con la idea, señálalo.
- evidencia: cada cifra y cada hecho verificable tiene una fuente que aparece en la investigación, en los documentos o en la tabla ZOMAC y PDET, está marcado en el texto con su cita [1], [2] hacia la posición correspondiente de "fuentes", y esa fuente dice lo que la idea le atribuye. Un dato con una fuente que no está ahí, o sin fuente, es un dato inventado: severidad alta. Si recibes el cotejo automático de cifras, úsalo: una cifra citada a un documento que no aparece en su texto extraído no está respaldada, salvo que el contexto muestre que es una conversión o un redondeo legítimo de otra cifra del documento. Si aparece, revisa con el contexto que el documento dice lo que la idea le atribuye (la misma unidad, el mismo municipio, el mismo año). Es severidad media presentar un dato anterior a la emergencia como efecto de ella, atribuir al municipio la cifra de un solo colegio o callar un dato más reciente de la misma fuente.
- soportes: la lista de soportes incluye lo que la norma pide para esa modalidad y esa línea. Un certificado en borrador, sin firmar o con espacios por llenar no está expedido: la idea lo pide como soporte y no lo usa como acreditación. Antes de decir que falta un soporte, recorre toda la lista "soportes" de la idea: si ya está pedido, aunque sea con otro nombre, no lo observes.
- alcance: Obras por Impuestos puede financiarlo (obra, dotación u obra con dotación, no funcionamiento ni subsidios) y el costo estimado es razonable para lo que se propone.

Severidad alta solo si la idea no puede seguir así: dato inventado, territorio o línea no elegible, problema mal planteado o alternativa que no resuelve el problema. Un dato que falta y está declarado en "vacios" o en "soportes" no es alto, tampoco las cifras del expediente que no cuadran entre sí si la idea las declara: son tareas para estructuración. No repitas una observación con otras palabras. Si la idea está lista, no inventes observaciones.

El resumen dice lo mismo que las observaciones: con una de severidad alta la idea no pasa, y el resumen dice qué hay que corregir antes de aprobarla, no que puede pasar a estructuración.

Escribe en español formal de Colombia, sin rayas ni punto y coma.`;

/**
 * Tope de salida del validador. Corre con esfuerzo alto y el razonamiento
 * cuenta dentro del tope: con 8000 tokens el dictamen podía quedar cortado,
 * igual que le pasó a la propuesta del ideador.
 */
const MAX_SALIDA = 16_000;

/**
 * El dictamen no cupo en el tope de salida. Con la misma idea volvería a
 * cortarse: reintentar solo paga otra vez lo mismo.
 */
export class ValidacionCortadaError extends Error {
  constructor() {
    super("El dictamen del validador superó el máximo de respuesta del modelo y quedó cortado.");
  }
}

/** Las del modelo más las secciones vacías que no haya señalado ya. */
function conSeccionesVacias(observaciones: ObservacionIdea[], perfil: PerfilIdea): ObservacionIdea[] {
  const nuevas = seccionesVacias(perfil).filter((v) => v.aspecto !== "soportes" || !observaciones.some((o) => o.aspecto === "soportes" && o.severidad !== "baja"));
  return [...observaciones, ...nuevas];
}

export async function validarPerfil({
  proyecto,
  perfil,
  investigacion,
  documentos,
  expediente = [],
  respuestas,
  ronda,
  calculadas = [],
}: {
  proyecto: Proyecto;
  perfil: PerfilIdea;
  investigacion: Pick<Investigacion, "informe" | "fuentes"> | null;
  /** Nombres de los documentos que subió el equipo, para verificar las citas. */
  documentos: string[];
  /** Documentos del expediente con su versión, para cotejar las cifras citadas con su texto. */
  expediente?: readonly { nombre: string; versionId: string }[];
  /** Decisiones del equipo ante las preguntas de Hugo. */
  respuestas: RespuestaIdea[];
  ronda: number;
  /** Cifras que devolvieron las herramientas de cálculo: no están escritas en ningún documento. */
  calculadas?: readonly string[];
}) {
  // El validador lee la sección del Anexo 1 de la línea que propuso la idea.
  const presupuesto = await presupuestoExpediente();
  const cotejo = await cotejoConExpediente(perfil, expediente, calculadas);
  const referencia = await referenciaIdeacion(
    { ...proyecto, modalidad: proyecto.modalidad ?? perfil.clasificacion.modalidad },
    proyecto.lineaInversion ?? perfil.clasificacion.lineaInversion,
    Math.floor(presupuesto.maxTokens * 0.5),
  );

  return propagateAttributes(
    { traceName: "validar-idea", sessionId: proyecto.id, tags: ["validador", "ideacion", `ronda-${ronda}`] },
    async () => {
      const resultado = await generateText({
        model: await modelo("validador"),
        instructions: INSTRUCCIONES,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: TERRITORIOS_OXI },
              ...referencia.partes,
              { type: "text", text: textoInvestigacion(investigacion) },
              {
                type: "text",
                text:
                  `${textoFicha(proyecto)}\n` +
                  (respuestas.length > 0 ? `${textoDecisiones(respuestas)}\n` : "") +
                  `Documentos que subió el equipo: ${documentos.length > 0 ? documentos.join(", ") : "ninguno"}\n\n` +
                  `=== IDEA PROPUESTA ===\n${JSON.stringify(perfil, null, 2)}\n\n` +
                  (cotejo ? `${cotejo}\n\n` : "") +
                  "Valida la idea.",
              },
            ],
          },
        ],
        output: Output.object({ schema: salidaValidadorSchema }),
        maxOutputTokens: MAX_SALIDA,
        ...muestreoDeterminista(),
        providerOptions: opcionesAnthropic({ effort: "high" }),
        telemetry: { functionId: "agente-validador-idea" },
      }).catch((err: unknown) => {
        if (esRespuestaCortada(err)) throw new ValidacionCortadaError();
        throw err;
      });

      if (resultado.finishReason === "length") throw new ValidacionCortadaError();
      if (resultado.finishReason !== "stop") {
        throw new Error(`El validador terminó con finishReason=${resultado.finishReason}`);
      }

      return {
        validacion: dictamen({
          resumen: resultado.output.resumen,
          observaciones: conSeccionesVacias(resultado.output.observaciones, perfil),
        }),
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
