"use server";

import { refresh } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { confirmarCambioAlcance, type ResultadoConfirmar } from "./data/confirmar-cambio-alcance";
import { descartarCambioAlcance } from "./data/descartar-cambio-alcance";
import { MOTIVO_CERRADO } from "./domain/estados";
import { resolverCambioSchema } from "./schemas";

const MOTIVOS: Record<Exclude<ResultadoConfirmar, "confirmado">, string> = {
  ya_resuelto: "Alguien ya confirmó o descartó este cambio.",
  desactualizado: "El alcance o los municipios cambiaron después de esta propuesta. Descártala y pídele a Hugo que la haga de nuevo.",
  cerrado: MOTIVO_CERRADO,
  ficha_cerrada: "El proyecto ya se evaluó y los municipios de la ficha no se pueden corregir. Descarta este cambio y pide solo el de las sedes.",
};

/** Una persona confirma un cambio del alcance. Queda en el registro con su nombre. */
export async function confirmarCambio(input: z.input<typeof resolverCambioSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const resultado = await confirmarCambioAlcance({ ...resolverCambioSchema.parse(input), usuario });
  refresh();
  return resultado === "confirmado" ? null : { error: MOTIVOS[resultado] };
}

/** Descarta un cambio propuesto sin tocar el alcance. */
export async function descartarCambio(input: z.input<typeof resolverCambioSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const descartado = await descartarCambioAlcance({ ...resolverCambioSchema.parse(input), usuario });
  refresh();
  return descartado ? null : { error: MOTIVOS.ya_resuelto };
}
