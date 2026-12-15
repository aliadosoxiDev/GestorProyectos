"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Mientras Hugo lee un proyecto, vuelve a pedir la página para mostrar su propuesta cuando termine. */
export function RefrescarMientras({ activo }: { activo: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!activo) return;
    const intervalo = window.setInterval(() => router.refresh(), 5_000);
    return () => window.clearInterval(intervalo);
  }, [activo, router]);
  return null;
}
