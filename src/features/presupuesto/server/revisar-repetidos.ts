import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { Presupuesto } from "@/db/schema";
import { modelo, opcionesAnthropic } from "@/lib/ai/models";
import { pesos } from "../domain/pesos";
import { revisables, type ParRepetido } from "../domain/repetidos";

const INSTRUCCIONES = `Revisas la lista de ítems de un presupuesto para que nada se pague dos veces.

Un ítem está repetido si otro ítem de la lista, con un precio único, ya trae ese mismo bien o servicio: por ejemplo, la formación, el software o el transporte que ya vienen dentro de un paquete integral, aunque aquí los cotice otro proveedor.

- Básate en lo que dicen el concepto de cada ítem, sus otras ofertas y las observaciones. Si una oferta es parcial porque no trae la formación, el paquete sí la trae.
- Las observaciones pueden afirmar que algo no se sumó y aun así estar en la lista: cuenta lo que está en la lista.
- No están repetidos dos equipos distintos, el mismo bien para otra sede o tramo, ni un servicio que nadie dice que venga en otro ítem. Que dos ítems sean del mismo proveedor no basta.
- Si tienes duda, déjalo en null.`;

const revisionSchema = z.object({
  incluyeCadaPaquete: z
    .array(z.object({ numero: z.number().int().describe("Número del ítem que es un paquete."), incluye: z.string().describe("Qué bienes y servicios trae en su precio. Máximo 40 palabras.") }))
    .describe("Los ítems que traen varios bienes o servicios en un solo precio. Lista vacía si no hay."),
  items: z
    .array(
      z.object({
        numero: z.number().int(),
        razon: z.string().describe("Si otro ítem ya trae este bien o servicio, qué texto lo dice. Máximo 25 palabras."),
        yaLoTrae: z.number().int().nullable().describe("Número del otro ítem que ya lo trae en su precio. null si ninguno."),
      }),
    )
    .describe("Todos los ítems de la lista, uno por uno, también los que no están repetidos."),
});

/**
 * Qué ítems ya vienen en el precio de otro. Va en una llamada corta, sin el
 * expediente: al armar el presupuesto Hugo lo advertía en sus observaciones,
 * pero no lo corregía ni lo marcaba en un campo del ítem.
 */
export async function revisarRepetidos(proyectoId: string, presupuesto: Presupuesto, observaciones: readonly string[], abortSignal?: AbortSignal) {
  const items = revisables(presupuesto);
  if (items.length < 2) return { pares: [] as ParRepetido[], usage: { entrada: 0, salida: 0 } };
  const lista = items.map((p, i) =>
    [
      `${i + 1}. ${p.concepto}`,
      `   Proveedor: ${p.proveedor || "no dice"}. Cantidad: ${p.cantidad ?? "sin definir"} (${p.unidad}). Valor unitario: ${pesos(p.valorUnitario!)}.`,
      p.fuentePrecio?.referencia && `   Fuente: ${p.fuentePrecio.referencia}`,
      ...(p.cotizaciones ?? []).map((q) => `   Otra oferta: ${q.proveedor}, ${pesos(q.valorUnitario)}.${q.motivo ? ` ${q.motivo}` : ""}`),
    ].filter(Boolean).join("\n"),
  );
  return propagateAttributes({ traceName: "armar-presupuesto", sessionId: proyectoId, tags: ["presupuestador"] }, async () => {
    const r = await generateText({
      model: await modelo("presupuestador"),
      instructions: INSTRUCCIONES,
      prompt: [`=== ÍTEMS ===\n${lista.join("\n")}`, observaciones.length > 0 && `=== OBSERVACIONES DE QUIEN LO ARMÓ ===\n${observaciones.map((o) => `- ${o}`).join("\n")}`].filter(Boolean).join("\n\n"),
      output: Output.object({ schema: revisionSchema }),
      maxOutputTokens: 8_000,
      abortSignal,
      providerOptions: opcionesAnthropic({ effort: "medium" }),
      telemetry: { functionId: "revisar-repetidos" },
    });
    const id = (n: number) => items[n - 1]?.id;
    return {
      pares: r.output.items.flatMap(({ numero, yaLoTrae }) => {
        const item = id(numero);
        const paquete = yaLoTrae === null ? undefined : id(yaLoTrae);
        return item && paquete ? [{ item, paquete }] : [];
      }),
      usage: { entrada: r.totalUsage.inputTokens ?? 0, salida: r.totalUsage.outputTokens ?? 0 },
    };
  });
}
