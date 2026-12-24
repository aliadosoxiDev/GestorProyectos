import "server-only";
import { sql } from "drizzle-orm";
import { hilos, mensajesFase, type FaseHilo } from "@/db/schema";

/** La etapa del proyecto cuando se escribió un mensaje de `mensajes_fase`. Los de antes de guardarla, la de su hilo. */
export const etapaDeMensajeFase = sql<FaseHilo>`coalesce(${mensajesFase.datos} ->> 'etapa', ${hilos.fase}::text)`;
