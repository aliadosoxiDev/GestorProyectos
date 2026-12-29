"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";

/**
 * Corre `tarea` cada `cadaMs` mientras `activo`. Con la pestaña oculta se
 * detiene. Al volver a la pestaña la corre de inmediato y sigue.
 */
export function useMientrasVisible(activo: boolean, cadaMs: number, tarea: () => void) {
  const correr = useEffectEvent(tarea);
  useEffect(() => {
    if (!activo) return;
    let id: number | undefined;
    const iniciar = () => {
      if (id === undefined) id = window.setInterval(() => correr(), cadaMs);
    };
    const detener = () => {
      window.clearInterval(id);
      id = undefined;
    };
    const alCambiarVisibilidad = () => {
      if (document.hidden) return detener();
      correr();
      iniciar();
    };
    if (!document.hidden) iniciar();
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    return () => {
      detener();
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, [activo, cadaMs]);
}

/**
 * Vuelve a pedir la página cada `cadaMs` mientras `activo`. No con la pestaña
 * oculta: cada refresco repite todas las consultas de la página
 * (el expediente entero, la ideación, el índice de la biblioteca) y una
 * pestaña olvidada las repetía durante todo el proceso.
 */
export function useRefrescoPeriodico(activo: boolean, cadaMs: number) {
  const router = useRouter();
  useMientrasVisible(activo, cadaMs, () => router.refresh());
}

/** Refresca la página mientras un proceso trabaja en segundo plano. */
export function AutoRefresco({ activo, cadaMs = 5000 }: { activo: boolean; cadaMs?: number }) {
  useRefrescoPeriodico(activo, cadaMs);
  return null;
}
