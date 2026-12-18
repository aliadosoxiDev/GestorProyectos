"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Vuelve a pedir la página cada `cadaMs` mientras `activo`. Con la pestaña
 * oculta se detiene: cada refresco repite todas las consultas de la página
 * (el expediente entero, la ideación, el índice de la biblioteca) y una
 * pestaña olvidada las repetía durante todo el proceso. Al volver a la
 * pestaña refresca de inmediato y sigue.
 */
export function useRefrescoPeriodico(activo: boolean, cadaMs: number) {
  const router = useRouter();
  useEffect(() => {
    if (!activo) return;
    let id: number | undefined;
    const iniciar = () => {
      if (id === undefined) id = window.setInterval(() => router.refresh(), cadaMs);
    };
    const detener = () => {
      window.clearInterval(id);
      id = undefined;
    };
    const alCambiarVisibilidad = () => {
      if (document.hidden) return detener();
      router.refresh();
      iniciar();
    };
    if (!document.hidden) iniciar();
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    return () => {
      detener();
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, [activo, cadaMs, router]);
}

/** Refresca la página mientras un proceso trabaja en segundo plano. */
export function AutoRefresco({ activo, cadaMs = 5000 }: { activo: boolean; cadaMs?: number }) {
  useRefrescoPeriodico(activo, cadaMs);
  return null;
}
