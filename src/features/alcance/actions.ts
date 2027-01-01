"use server";

import { refresh } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { descartarCambioAlcance } from "./data/descartar-cambio-alcance";
import { marcarAlDia } from "./data/marcar-al-dia";
import { darPorRevisadoSchema, resolverCambioSchema } from "./schemas";
import { confirmarCambioDe, MOTIVOS_CONFIRMAR_CAMBIO } from "./server/confirmar-cambio";

/** Una persona confirma un cambio del alcance. Queda en el registro con su nombre. */
export async function confirmarCambio(input: z.input<typeof resolverCambioSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const resultado = await confirmarCambioDe({ ...resolverCambioSchema.parse(input), usuario });
  refresh();
  return resultado;
}

/** Descarta un cambio propuesto sin tocar el alcance. */
export async function descartarCambio(input: z.input<typeof resolverCambioSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const descartado = await descartarCambioAlcance({ ...resolverCambioSchema.parse(input), usuario });
  refresh();
  return descartado ? null : { error: MOTIVOS_CONFIRMAR_CAMBIO.ya_resuelto };
}

/** Una persona revisó algo que se hizo con el alcance anterior y no hace falta rehacerlo. */
export async function darPorRevisado(input: z.input<typeof darPorRevisadoSchema>): Promise<void> {
  const { nombre } = await requireUser();
  await marcarAlDia({ ...darPorRevisadoSchema.parse(input), nombre });
  refresh();
}
