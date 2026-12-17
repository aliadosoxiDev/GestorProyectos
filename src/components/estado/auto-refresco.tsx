"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Refresca la página mientras un proceso trabaja en segundo plano. */
export function AutoRefresco({ activo, cadaMs = 5000 }: { activo: boolean; cadaMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!activo) return;
    const id = setInterval(() => router.refresh(), cadaMs);
    return () => clearInterval(id);
  }, [activo, cadaMs, router]);
  return null;
}
