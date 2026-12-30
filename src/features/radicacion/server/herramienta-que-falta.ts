import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { obtenerInsumosRadicacion } from "../data/obtener-insumos-radicacion";
import { NOMBRE_ETAPA_PENDIENTE, queFalta } from "../domain/que-falta";

/** Cómo usan los agentes `queFalta`: va en las instrucciones de cada uno. */
export const REGLA_QUE_FALTA =
  "Cuando el equipo pregunte qué falta, qué sigue o si el proyecto ya se puede radicar, usa queFalta: trae lo pendiente del proyecto entero, en el orden de las etapas, con su motivo y con quién lo resuelve y con qué. No lo deduzcas de memoria. " +
  "Cierra tus respuestas con el siguiente paso cuando haya uno claro: el primer pendiente de queFalta. Si lo resuelve una herramienta de otra etapa, dile al equipo que se lo pida a Hugo en el chat de esa etapa. Si lo resuelve una persona (aprobar, confirmar una cifra, declarar listo): si tienes la herramienta para proponerlo, propónlo y la persona lo confirma en la tarjeta. Si no, dile dónde está el botón: tú no lo haces.";

/**
 * Lo pendiente del proyecto con su motivo y con quién lo resuelve, leído en el
 * momento: lo que cambió en otro hilo o en la tabla ya cuenta.
 */
export function herramientaQueFalta(proyectoId: string) {
  return {
    queFalta: tool({
      description:
        "Lo que le falta al proyecto para llegar a radicar, en el orden de las etapas (Ideación, Estructuración, Formulación y Radicación): " +
        "el alcance por confirmar o hecho con cifras anteriores, la idea, el expediente, el presupuesto, los requisitos, el documento técnico y la decisión de declararlo listo. " +
        "Cada pendiente trae qué falta, quién lo resuelve y con qué herramienta o botón. El primero es el siguiente paso.",
      inputSchema: z.object({}),
      execute: async () => {
        const insumos = await obtenerInsumosRadicacion(proyectoId);
        if (!insumos) return { error: "El proyecto ya no existe." };
        const { pendientes, nota } = queFalta(insumos);
        return {
          ...(nota ? { nota } : {}),
          pendientes: pendientes.map((p) => ({ etapa: NOMBRE_ETAPA_PENDIENTE[p.etapa], que: p.titulo, falta: p.detalle, resuelve: p.resuelve })),
        };
      },
    }),
  };
}
