"use client";

import { useState, useTransition } from "react";
import { Check, RotateCcw, Sparkles, X } from "lucide-react";
import { AutoRefresco } from "@/components/auto-refresco";
import { revisarEvaluacion, solicitarEvaluacion } from "@/features/evaluaciones/actions";

export function BotonEvaluar({
  proyectoId,
  deshabilitado,
  secundario = false,
  etiqueta = "Evaluar completitud",
}: {
  proyectoId: string;
  deshabilitado: boolean;
  /** Cuando ya hay un resultado vigente, volver a evaluar no es la acción principal. */
  secundario?: boolean;
  etiqueta?: string;
}) {
  const [pendiente, iniciar] = useTransition();
  // Fecha de la evaluación vigente cuando nada cambió desde ella.
  const [sinCambios, setSinCambios] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  const evaluar = (forzar: boolean) => {
    setError(null);
    iniciar(async () => {
      try {
        const resultado = await solicitarEvaluacion(proyectoId, { forzar });
        setSinCambios(resultado.estado === "sin_cambios" ? resultado.evaluadaEn : null);
      } catch {
        setError("No se pudo iniciar la evaluación. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={() => evaluar(false)}
        disabled={pendiente || deshabilitado}
        className={
          secundario
            ? "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            : "boton-marca inline-flex cursor-pointer items-center gap-1.5 px-5 py-2 text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        }
      >
        {secundario ? <RotateCcw size={14} /> : <Sparkles size={14} />}
        {pendiente ? "Enviando…" : etiqueta}
      </button>
      {sinCambios && (
        <div
          role="status"
          className="max-w-xs space-y-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-sm dark:border-white/10 dark:bg-[#121824] dark:text-slate-300"
        >
          <p>
            Nada cambió desde la evaluación del{" "}
            {sinCambios.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}. El resultado
            vigente ya es el de este expediente.
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            Repetirla solo daría otra muestra del mismo modelo, que puede diferir en los requisitos sin consenso.
          </p>
          <div className="flex gap-x-3 pt-0.5">
            <button
              type="button"
              onClick={() => evaluar(true)}
              disabled={pendiente}
              className="cursor-pointer font-medium text-slate-900 underline-offset-2 hover:underline disabled:opacity-60 dark:text-slate-100"
            >
              Evaluar de todos modos
            </button>
            <button
              type="button"
              onClick={() => setSinCambios(null)}
              className="cursor-pointer text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}

export function FormularioRevision({ evaluacionId }: { evaluacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Inngest registra la decisión en segundo plano: tras enviarla, refrescamos
  // hasta que la evaluación cambie de estado y este formulario se desmonte.
  const [enviada, setEnviada] = useState<"aprobar" | "rechazar" | null>(null);
  const ocupado = pendiente || enviada !== null;

  const decidir = (aprobada: boolean) => {
    setError(null);
    iniciar(async () => {
      try {
        await revisarEvaluacion({ evaluacionId, aprobada, comentario: comentario || null });
        setEnviada(aprobada ? "aprobar" : "rechazar");
      } catch {
        setError("No se pudo registrar la revisión. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="space-y-3">
      <AutoRefresco activo={enviada !== null} cadaMs={1500} />
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Comentario para el equipo (opcional)</span>
        <textarea
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          placeholder="Qué falta, qué ajustar o por qué lo apruebas"
          rows={3}
          disabled={ocupado}
          className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#0e131e] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20"
        />
      </label>
      {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => decidir(false)}
          disabled={ocupado}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
        >
          <X size={14} />
          {enviada === "rechazar" ? "Registrando…" : "Rechazar"}
        </button>
        <button
          type="button"
          onClick={() => decidir(true)}
          disabled={ocupado}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Check size={14} />
          {enviada === "aprobar" ? "Registrando…" : "Aprobar"}
        </button>
      </div>
    </div>
  );
}
