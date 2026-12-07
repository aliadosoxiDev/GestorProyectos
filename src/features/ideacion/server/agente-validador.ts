import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import type { ObservacionIdea, PerfilIdea, Proyecto } from "@/db/schema";
import { modelo, muestreoDeterminista, opcionesAnthropic, presupuestoExpediente } from "@/lib/ai/models";
import { salidaValidadorSchema } from "../schemas";
import { dictamen } from "../validacion";
import { referenciaIdeacion, textoInvestigacion } from "./agente-ideador";
import { textoFicha } from "./ficha";
import type { Investigacion } from "./investigar";

export const INSTRUCCIONES = `Eres el agente validador de Aliados Oxi. Revisas con criterio de pasa o no pasa la idea de proyecto que propuso el agente de ideación, antes de que el equipo la apruebe y el proyecto pase a estructuración por Obras por Impuestos.

Revisa, en este orden:
- problema: el problema central es una situación negativa de la población, no la falta de una solución. Las causas y los efectos tienen sentido.
- coherencia: los objetivos específicos atacan las causas directas, el objetivo general es el problema en positivo y la alternativa con sus productos lo resuelve.
- territorio: el territorio puede usar la modalidad propuesta. En Reconstrucción, la idea nombra una afectación registrada por la UNGRD y muestra la relación directa del proyecto con ella. En la ordinaria, el territorio es ZOMAC o está habilitado.
- clasificacion: la línea de inversión, el tipo de intervención, la tipología y la fase corresponden a lo que se propone hacer, según el Anexo 1 y el manual. Respeta lo que el equipo ya eligió en la ficha: si choca con la idea, señálalo.
- evidencia: cada cifra y cada hecho verificable tiene una fuente que aparece en la investigación o en los documentos. Un dato con una fuente que no está ahí, o sin fuente, es un dato inventado: severidad alta.
- soportes: la lista de soportes incluye lo que la norma pide para esa modalidad y esa línea.
- alcance: Obras por Impuestos puede financiarlo (obra, dotación u obra con dotación, no funcionamiento ni subsidios) y el costo estimado es razonable para lo que se propone.

Severidad alta solo si la idea no puede seguir así: dato inventado, territorio o línea no elegible, problema mal planteado o alternativa que no resuelve el problema. Un dato que falta y está declarado en "vacios" no es alto. No repitas una observación con otras palabras. Si la idea está lista, no inventes observaciones.

Escribe en español formal de Colombia, sin rayas ni punto y coma.`;

export async function validarPerfil({
  proyecto,
  perfil,
  investigacion,
  documentos,
  ronda,
}: {
  proyecto: Proyecto;
  perfil: PerfilIdea;
  investigacion: Pick<Investigacion, "informe" | "fuentes"> | null;
  /** Nombres de los documentos que subió el equipo, para verificar las citas. */
  documentos: string[];
  ronda: number;
}) {
  // El validador lee la sección del Anexo 1 de la línea que propuso la idea.
  const presupuesto = await presupuestoExpediente();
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
              ...referencia.partes,
              { type: "text", text: textoInvestigacion(investigacion) },
              {
                type: "text",
                text:
                  `${textoFicha(proyecto)}\n` +
                  `Documentos que subió el equipo: ${documentos.length > 0 ? documentos.join(", ") : "ninguno"}\n\n` +
                  `=== IDEA PROPUESTA ===\n${JSON.stringify(perfil, null, 2)}\n\nValida la idea.`,
              },
            ],
          },
        ],
        output: Output.object({ schema: salidaValidadorSchema }),
        maxOutputTokens: 8_000,
        ...muestreoDeterminista(),
        providerOptions: opcionesAnthropic({ effort: "high" }),
        telemetry: { functionId: "agente-validador-idea" },
      });

      if (resultado.finishReason !== "stop") {
        throw new Error(`El validador terminó con finishReason=${resultado.finishReason}`);
      }

      return {
        validacion: dictamen({
          resumen: resultado.output.resumen,
          observaciones: resultado.output.observaciones satisfies ObservacionIdea[],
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
