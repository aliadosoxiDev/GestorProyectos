"use server";

import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { marcarVistas } from "./data/marcar-vistas";
import { marcarVistasSchema } from "./schemas";

/** La persona cerró el aviso: no se le vuelve a mostrar hasta la próxima publicación. */
export async function marcarNovedadesVistas(input: z.input<typeof marcarVistasSchema>) {
  const usuario = await requireUser();
  const { numero } = marcarVistasSchema.parse(input);
  await marcarVistas(usuario.id, numero);
}
