import type { PropuestaCriterios } from "@/db/schema";

/** Lo más que puede durar una lectura: Inngest la cancela al pasarlo (`aprender-criterios`). */
export const MINUTOS_PARA_LEER = 20;

/** El tope más lo que una lectura puede esperar en la cola de Inngest antes de empezar. */
const MINUTOS_LECTURA_VENCIDA = MINUTOS_PARA_LEER + 10;

/** Momento antes del cual una lectura que sigue en curso se perdió: nadie la marcará fallida. */
export const limiteLectura = (ahora = new Date()) => new Date(ahora.getTime() - MINUTOS_LECTURA_VENCIDA * 60_000);

/** Si Hugo sigue leyendo el proyecto de esta propuesta. */
export const leyendo = (p: Pick<PropuestaCriterios, "estado" | "createdAt">, ahora = new Date()) =>
  p.estado === "en_curso" && p.createdAt >= limiteLectura(ahora);
