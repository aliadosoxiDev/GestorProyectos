import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import type { DocumentoTecnico, ObservacionFormulacion } from "@/db/schema";
import { modelo, muestreoDeterminista, opcionesAnthropic } from "@/lib/ai/models";
import { esRespuestaCortada } from "@/lib/ai/respuesta-cortada";
import { errorDeContexto } from "@/lib/ai/partes-documento";
import { documentoEnTexto } from "../domain/documento-texto";
import { salidaValidadorSchema } from "../schemas";
import { dictamen } from "../domain/validacion";
import type { ContextoFormulacion } from "./contexto";

export const INSTRUCCIONES = `Eres el agente validador de Aliados Oxi. Revisas con criterio de pasa o no pasa el documento técnico que redactó el agente formulador, antes de que el equipo lo apruebe y la entidad lo radique.

Tienes a la vista la biblioteca de referencia, el expediente del proyecto, la ficha, la idea aprobada y la evaluación del expediente. Revisa:
- evidencia: cada cifra, meta, nombre de sede o instrumento de planeación sale del expediente, de la idea aprobada o del alcance vigente. Una cifra que no aparece en las fuentes es un dato inventado: severidad alta. Las cifras del ejemplo de la biblioteca copiadas en este proyecto también.
- coherencia: el problema, las causas, los objetivos, la alternativa, los productos, el presupuesto, los indicadores y el cronograma cuentan la misma historia. Población, costo y duración no se contradicen entre capítulos.
- alcance: si viene el alcance vigente, los municipios, las sedes y las cantidades del documento son los de ahí, aunque un soporte diga otra cosa. Una cifra de un alcance anterior en la prosa es severidad alta. El presupuesto y el modelo MGA pueden ser de antes: que sus cantidades no coincidan con el alcance lo avisa el sistema, no lo observes ni pidas escribir las de ellos. Tampoco observes las cifras viejas de los árboles y las tablas que puso el código.
- presupuesto: si viene el presupuesto de Estructuración, el total, el valor de cada componente y la duración que diga cualquier capítulo son los de ahí. Una cifra distinta es severidad alta. Las tablas de los capítulos presupuesto y cronograma las puso el código con esos datos: no las observes por su contenido.
- modelo MGA: si viene el modelo, las tablas con fuente "Elaboración propia con el modelo MGA del proyecto", el árbol de problemas, los objetivos y las cifras de población, magnitud, valor total y duración los puso el código desde el modelo. No observes su contenido ni la coherencia de la cadena de valor: la comprueba el sistema. Sí observa la prosa que los contradiga.
- norma: el documento dice lo que la norma y el Anexo 1 piden para la línea de inversión. En Reconstrucción, el vínculo con la afectación registrada por la UNGRD está explicado. Si el territorio y la línea caben en el régimen lo comprueba el sistema con la ficha: no lo observes.
- completitud: cada capítulo de la plantilla tiene contenido sustantivo. Un capítulo de relleno es severidad media. Los que están sin redactar los avisa el sistema: no los observes.
- preguntas del evaluador: lee el documento como lo hacen el ministerio y el DNP y observa, en la prosa, lo que no se pueda responder con él. La magnitud describe la situación actual con cifras y una comparación con la media territorial o nacional, no la meta. El problema es una deficiencia y no la falta de la solución. El objetivo general se mide con un resultado y no con lo que se entrega. Las cantidades dicen cómo se calcularon, por sede cuando hay varias. El diagnóstico dice qué evidencia lo soporta. Alguien se compromete a operar y mantener, con una fuente de recursos permanente. El cronograma incluye preparación, fiducia, interventoría y cierre. Son severidad media, salvo que la cifra se contradiga con otra. Si falta el soporte, di qué documento lo resuelve. No reabras lo que el equipo ya decidió.
- calidad: prosa técnica y concreta, tablas completas con su fuente, sin repetir el mismo texto en varios capítulos.

Severidad alta solo si el documento no se puede radicar así: dato inventado, incoherencia de fondo, cifras que se contradicen o algo que la modalidad no financia. Un dato marcado "por confirmar" y declarado en los vacíos no es alto. Escribe una observación por problema y máximo 20, de la más grave a la menos: si un problema está en varios capítulos, ponla en el principal y nombra los demás. No repitas una observación con otras palabras. Nombra siempre el capítulo por su id. Si el documento está listo, no inventes observaciones.

Escribe en español formal de Colombia, sin rayas ni punto y coma.`;

export async function validarDocumento({
  contexto,
  documento,
  proyectoId,
  ronda,
  abortSignal,
}: {
  contexto: ContextoFormulacion;
  documento: DocumentoTecnico;
  proyectoId: string;
  ronda: number;
  abortSignal?: AbortSignal;
}) {
  return propagateAttributes(
    { traceName: "validar-documento-tecnico", sessionId: proyectoId, tags: ["validador", "formulacion", `ronda-${ronda}`] },
    async () => {
      const revisar = async (muestreo: ReturnType<typeof muestreoDeterminista>) => generateText({
        model: await modelo("validador"),
        instructions: INSTRUCCIONES,
        messages: [
          {
            role: "user",
            content: [
              ...contexto.partes,
              { type: "text", text: `=== DOCUMENTO TÉCNICO PROPUESTO ===\n${documentoEnTexto(documento)}\n\n${contexto.recordatorio ? `${contexto.recordatorio}\n\n` : ""}Valida el documento.` },
            ],
          },
        ],
        output: Output.object({ schema: salidaValidadorSchema }),
        maxOutputTokens: 12_000,
        abortSignal,
        ...muestreo,
        providerOptions: opcionesAnthropic({ effort: "high" }),
        telemetry: { functionId: "agente-validador-documento" },
      });
      const resultado = await revisar(muestreoDeterminista())
        // DeepSeek a veces repite la misma observación hasta el máximo de salida. Sin azar volvería a
        // hacer lo mismo, así que se pide una vez más con el muestreo del proveedor.
        .catch((err: unknown) => {
          if (!esRespuestaCortada(err)) throw err;
          console.warn("validador del documento técnico: respuesta cortada, se pide otra vez con otro muestreo");
          return revisar({});
        })
        .catch((err: unknown) => {
          throw errorDeContexto(err, "una validación del documento técnico") ?? err;
        });

      if (resultado.finishReason !== "stop") {
        throw new Error(`El validador terminó con finishReason=${resultado.finishReason}`);
      }

      return {
        validacion: dictamen({
          resumen: resultado.output.resumen,
          observaciones: resultado.output.observaciones satisfies ObservacionFormulacion[],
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
