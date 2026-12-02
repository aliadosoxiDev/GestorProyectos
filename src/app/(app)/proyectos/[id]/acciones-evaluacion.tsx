"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { revisarEvaluacion, solicitarEvaluacion } from "@/features/proyectos/actions";

export function BotonEvaluar({ proyectoId, deshabilitado }: { proyectoId: string; deshabilitado: boolean }) {
  const [pendiente, iniciar] = useTransition();
  return (
    <button
      onClick={() => iniciar(() => solicitarEvaluacion(proyectoId))}
      disabled={pendiente || deshabilitado}
      className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
    >
      {pendiente ? "Enviando…" : "Evaluar completitud"}
    </button>
  );
}

export function FormularioRevision({ evaluacionId }: { evaluacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [comentario, setComentario] = useState("");

  const decidir = (aprobada: boolean) =>
    iniciar(() => revisarEvaluacion({ evaluacionId, aprobada, comentario: comentario || null }));

  return (
    <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
      <p className="text-sm font-medium text-amber-900">Esta evaluación espera tu revisión.</p>
      <textarea
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
        placeholder="Comentarios para el equipo o para la siguiente iteración (opcional)"
        rows={3}
        className="w-full rounded-md border border-amber-200 bg-white px-3 py-2 text-sm"
      />
      <div className="flex gap-2">
        <button onClick={() => decidir(true)} disabled={pendiente} className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60">
          Aprobar
        </button>
        <button onClick={() => decidir(false)} disabled={pendiente} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">
          Rechazar
        </button>
      </div>
    </div>
  );
}

/** Refresca la página mientras el agente trabaja en segundo plano. */
export function AutoRefresco({ activo, cadaMs = 5000 }: { activo: boolean; cadaMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!activo) return;
    const id = setInterval(() => router.refresh(), cadaMs);
    return () => clearInterval(id);
  }, [activo, cadaMs, router]);
  return null;
}
