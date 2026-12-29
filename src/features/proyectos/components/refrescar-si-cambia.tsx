"use client";

import { useRouter } from "next/navigation";
import { useMientrasVisible } from "@/components/estado/auto-refresco";

const CADA_MS = 10_000;

/**
 * Trae a la pantalla lo que entró al proyecto desde Claude o desde otra
 * persona. Pregunta solo por la marca, al volver a la pestaña y cada pocos
 * segundos, y refresca si no es la que se está mostrando. Un canal en vivo no
 * sirve solo: con la pestaña oculta se pausa y pierde lo que llegó.
 */
export function RefrescarSiCambia({ proyectoId, marca }: { proyectoId: string; marca: string | null }) {
  const router = useRouter();
  useMientrasVisible(marca !== null, CADA_MS, async () => {
    try {
      const r = await fetch(`/api/proyectos/${proyectoId}/cambios`, { cache: "no-store" });
      // Sin sesión o con el proyecto borrado no hay marca: la siguiente navegación lo resuelve.
      if (!r.ok || !r.headers.get("content-type")?.includes("application/json")) return;
      const actual = (await r.json()) as { marca: string };
      if (actual.marca !== marca) router.refresh();
    } catch {
      // Sin conexión: se vuelve a preguntar en la próxima vuelta.
    }
  });
  return null;
}
