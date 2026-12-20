"use client";

import { useRefrescoPeriodico } from "@/components/estado/auto-refresco";

/** Mientras Hugo lee un proyecto, vuelve a pedir la página para mostrar su propuesta cuando termine. */
export function RefrescarMientras({ activo }: { activo: boolean }) {
  useRefrescoPeriodico(activo, 10_000);
  return null;
}
