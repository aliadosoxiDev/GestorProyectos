import type { MensajeFase } from "@/db/schema";
import { esperaRespuesta } from "./mensajes";

/** Lo que se muestra en un hilo de fase, en orden. */
export type ItemHiloFase =
  | {
      tipo: "mensaje";
      id: string;
      mensaje: MensajeFase;
      /** Lo escribió quien está mirando. */
      propio: boolean;
      en: Date;
      /** La última respuesta de Hugo: solo ella muestra sus respuestas sugeridas. */
      vigente: boolean;
    }
  /** Hugo está contestando este mensaje del equipo. */
  | { tipo: "pensando"; id: string; hiloId: string; mensajeId: string };

/** Qué hace el compositor: esperar a Hugo o mandarle un mensaje. No se cierra fuera de la etapa. */
export type ModoFase = "pensando" | "conversar";

/** Los mensajes de un hilo, en el orden en que se escribieron. Sin hilo (el principal aún no existe), ninguno. */
export function mensajesDeHiloFase(mensajes: readonly MensajeFase[], hiloId: string | null): MensajeFase[] {
  return hiloId ? mensajes.filter((m) => m.hiloId === hiloId) : [];
}

export function armarHiloFase({
  mensajes,
  usuarioId,
  ahora = new Date(),
}: {
  /** Los mensajes del hilo abierto. */
  mensajes: readonly MensajeFase[];
  usuarioId: string;
  ahora?: Date;
}): ItemHiloFase[] {
  const ultimo = mensajes.at(-1);
  const items: ItemHiloFase[] = mensajes.map((m) => ({
    tipo: "mensaje",
    id: m.id,
    mensaje: m,
    propio: m.de === "equipo" && m.autor === usuarioId,
    en: new Date(m.en),
    vigente: m === ultimo && m.de === "hugo" && !m.error,
  }));
  if (ultimo && esperaRespuesta(ultimo, ahora)) items.push({ tipo: "pensando", id: `${ultimo.id}:pensando`, hiloId: ultimo.hiloId, mensajeId: ultimo.id });
  return items;
}

export function modoFase({ mensajes, ahora = new Date() }: { mensajes: readonly MensajeFase[]; ahora?: Date }): ModoFase {
  return esperaRespuesta(mensajes.at(-1), ahora) ? "pensando" : "conversar";
}
