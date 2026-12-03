"use client";

import { useState, useTransition } from "react";
import { AutoRefresco } from "@/components/auto-refresco";
import { revisarEvaluacion, solicitarEvaluacion } from "@/features/evaluaciones/actions";

export function BotonEvaluar({ proyectoId, deshabilitado }: { proyectoId: string; deshabilitado: boolean }) {
  const [pendiente, iniciar] = useTransition();
  return (
    <button
      type="button"
      onClick={() => iniciar(() => solicitarEvaluacion(proyectoId))}
      disabled={pendiente || deshabilitado}
      className="cursor-pointer rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pendiente ? "Enviando…" : "Evaluar completitud"}
    </button>
  );
}

export function FormularioRevision({
  evaluacionId,
  integrado = false,
}: {
  evaluacionId: string;
  integrado?: boolean;
}) {
  const [pendiente, iniciar] = useTransition();
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Inngest registra la decisión en segundo plano: tras enviarla, refrescamos
  // hasta que la evaluación cambie de estado y este formulario se desmonte.
  const [enviada, setEnviada] = useState(false);
  const ocupado = pendiente || enviada;

  const decidir = (aprobada: boolean) => {
    setError(null);
    iniciar(async () => {
      try {
        await revisarEvaluacion({ evaluacionId, aprobada, comentario: comentario || null });
        setEnviada(true);
      } catch {
        setError("No se pudo registrar la revisión. Intenta de nuevo.");
      }
    });
  };

  return (
    <div
      className={
        integrado
          ? "flex flex-1 flex-col gap-3"
          : "space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4"
      }
    >
      <AutoRefresco activo={enviada} cadaMs={1500} />
      <p className="text-sm font-medium text-amber-950">
        {enviada ? "Registrando tu revisión…" : "Esta evaluación espera tu revisión."}
      </p>
      <textarea
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
        placeholder="Comentarios para el equipo o para la siguiente iteración (opcional)"
        rows={3}
        disabled={ocupado}
        className="w-full resize-y rounded-lg border border-amber-200/90 bg-white/90 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-200/70 disabled:opacity-60"
      />
      {error && <p className="text-xs text-red-700">{error}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => decidir(true)}
          disabled={ocupado}
          className="cursor-pointer rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {ocupado ? "Guardando…" : "Aprobar"}
        </button>
        <button
          type="button"
          onClick={() => decidir(false)}
          disabled={ocupado}
          className="cursor-pointer rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Rechazar
        </button>
      </div>
    </div>
  );
}
