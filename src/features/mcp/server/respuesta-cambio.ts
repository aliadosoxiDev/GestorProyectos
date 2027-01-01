import "server-only";
import { INICIO_NOTA_EXTERNA } from "@/features/agentes/domain/nota-externa";
import type { ResultadoCambio } from "../data/guardar-cambio";

/** Lo que se le dice a Claude cuando una entrega no se guardó, con cómo seguir. */
export function motivoSinGuardar(resultado: Exclude<ResultadoCambio, "guardado" | "ya_estaba">, releer: string): { error: string } {
  return {
    deshecho: { error: `Esta misma entrega ya se guardó y el equipo la deshizo en la app. No la repitas sin que la persona lo pida. Si lo pide, ${releer} y entrégala con la versión nueva.` },
    cambio: { error: `Lo que ibas a cambiar ya no está como lo leíste. No se guardó nada. Vuelve a empezar: ${releer}, mira qué cambió y cuéntaselo a la persona antes de entregar.` },
    hugo_contesta: { error: "Hugo está contestando en un chat de este proyecto y puede estar cambiando lo mismo. No se guardó nada. Espera a que termine y vuelve a leer." },
  }[resultado];
}

export const versionVieja = (releer: string) => ({
  error: `La \`version\` no es la vigente: cambió después de que la leíste, o no es de esta pieza. No se guardó nada. Ahora ${releer} y revisa si tu entrega sigue en pie.`,
});

export const YA_ESTABA = "Esta misma entrega ya estaba guardada. No se repitió.";
export const DESHACER = "El equipo lo ve en el chat, dentro del proyecto, y lo puede deshacer con el botón Deshacer del mensaje.";

/** El mensaje que queda en el chat. El inicio hace que Hugo no lo tome como suyo ni como una fuente. */
export const notaDeClaude = (...partes: (string | null | undefined | false)[]) => [INICIO_NOTA_EXTERNA, ...partes].filter(Boolean).join("\n\n");
