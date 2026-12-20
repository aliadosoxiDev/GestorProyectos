import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { Output, streamText } from "ai";
import type { PerfilIdea, Proyecto } from "@/db/schema";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { modeloElegido } from "@/features/conversaciones/server/modelo-elegido";
import { opcionesAnthropic } from "@/lib/ai/models";
import type { CampoReparable, FallaForma } from "../domain/forma";
import { perfilIdeaSchema } from "../schemas";

const INSTRUCCIONES = `Corriges campos mal llenados del perfil de un proyecto de inversión de Obras por Impuestos. El resto del perfil está bien y no cambia.

- Reescribe solo los campos que se te piden, con el contenido que corresponde según el resto del perfil y tus notas de trabajo.
- No cambies el proyecto: el problema, la población, los objetivos y la alternativa cuentan la misma versión que el resto del perfil.
- Cada cifra o hecho verificable lleva la cita [n] a su posición en la lista de fuentes del perfil, desde 1. No inventes cifras ni fuentes.
- Si se te pide la lista de fuentes, devuélvela completa: las que ya estaban en su mismo orden y las que falten al final, de modo que cada [n] citado en el perfil exista.

Escribe en español formal de Colombia, sin rayas ni punto y coma.`;

export type ResultadoReparacion = {
  /** El perfil con los campos reescritos. */
  perfil: PerfilIdea;
  usage: { entrada: number; salida: number; cacheLectura: number; cacheEscritura: number };
};

/**
 * Reescribe solo los campos que la revisión de forma encontró mal llenados (un
 * problema que dice «central», una cita [n] sin fuente). Antes esa falla
 * gastaba una ronda entera: volver a consultar el expediente, escribir notas y
 * el perfil completo, unos 5 minutos en el worker local, y la ronda que le
 * tocaba al validador. Aquí es una llamada corta con el perfil y las notas.
 */
export async function repararForma(entrada: {
  proyecto: Pick<Proyecto, "id">;
  perfil: PerfilIdea;
  fallas: readonly FallaForma[];
  /** Notas de la lectura del expediente con que se armó el perfil. */
  notas: string;
  eleccion?: EleccionModelo;
}): Promise<ResultadoReparacion> {
  const { proyecto, perfil, fallas, notas, eleccion } = entrada;
  const campos = [...new Set(fallas.map((f) => f.campo))];
  const mascara = Object.fromEntries(campos.map((c) => [c, true])) as Record<CampoReparable, true>;
  const esquema = perfilIdeaSchema.pick(mascara);

  const elegido = await modeloElegido("ideador", eleccion, "high");
  const pedido = [
    "=== PERFIL ===",
    JSON.stringify(perfil, null, 2),
    notas.trim() ? `=== TUS NOTAS DE TRABAJO ===\n${notas}` : "",
    "=== QUÉ CORREGIR ===",
    ...fallas.map((f) => `- ${f.observacion.detalle} ${f.observacion.sugerencia}`),
    `Devuelve solo estos campos: ${campos.join(", ")}.`,
  ].filter(Boolean).join("\n\n");

  return propagateAttributes(
    { traceName: "reparar-forma-idea", sessionId: proyecto.id, tags: ["ideador", "forma"] },
    async () => {
      let fallo: unknown = null;
      const respuesta = streamText({
        model: elegido.modelo,
        instructions: INSTRUCCIONES,
        // Pasar a limpio unos campos no necesita razonar a fondo.
        reasoning: elegido.esfuerzoMinimo,
        providerOptions: opcionesAnthropic({ effort: elegido.esfuerzoMinimo }),
        messages: [{ role: "user", content: pedido }],
        output: Output.object({ schema: esquema }),
        maxOutputTokens: 8_000,
        telemetry: { functionId: "reparar-forma-idea" },
        onError: ({ error }) => {
          fallo = error;
        },
      });
      await respuesta.consumeStream();
      if (fallo) throw fallo;
      const arreglo = (await respuesta.output) as Partial<PerfilIdea>;
      const uso = await respuesta.usage;
      return {
        perfil: { ...perfil, ...arreglo },
        usage: {
          entrada: uso.inputTokens ?? 0,
          salida: uso.outputTokens ?? 0,
          cacheLectura: uso.inputTokenDetails?.cacheReadTokens ?? 0,
          cacheEscritura: uso.inputTokenDetails?.cacheWriteTokens ?? 0,
        },
      };
    },
  );
}
