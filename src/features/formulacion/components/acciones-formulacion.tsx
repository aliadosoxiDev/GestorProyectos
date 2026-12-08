"use client";

import { useState, useTransition } from "react";
import { Check, PencilLine, RotateCcw, Sparkles } from "lucide-react";
import { AutoRefresco } from "@/components/auto-refresco";
import { revisarFormulacion, solicitarFormulacion } from "../actions";

const CAMPO =
  "w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#0e131e] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20";

/** Lanza la redacción del documento técnico, con indicaciones opcionales para Hugo. */
export function SolicitarFormulacion({ proyectoId, secundario = false }: { proyectoId: string; secundario?: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [abierto, setAbierto] = useState(!secundario);
  const [indicaciones, setIndicaciones] = useState("");
  const [error, setError] = useState<string | null>(null);

  const formular = () => {
    setError(null);
    iniciar(async () => {
      try {
        await solicitarFormulacion({ proyectoId, indicaciones: indicaciones || null });
        setIndicaciones("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar la redacción. Intenta de nuevo.");
      }
    });
  };

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
      >
        <RotateCcw size={14} />
        Volver a redactar
      </button>
    );
  }

  return (
    <div className="space-y-3">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Indicaciones para Hugo (opcional)</span>
        <textarea
          value={indicaciones}
          onChange={(e) => setIndicaciones(e.target.value)}
          placeholder="Por ejemplo: el presupuesto está en el Excel de la Secretaría, o enfatiza la afectación por la ola invernal de 2026"
          rows={2}
          maxLength={3000}
          disabled={pendiente}
          className={CAMPO}
        />
      </label>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={formular}
          disabled={pendiente}
          className="boton-marca inline-flex cursor-pointer items-center gap-1.5 px-5 py-2 text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Sparkles size={14} />
          {pendiente ? "Enviando…" : "Redactar con Hugo"}
        </button>
      </div>
    </div>
  );
}

/** Aprobar el documento o pedir ajustes. Pedir ajustes lanza otra redacción con el comentario. */
export function RevisionFormulacion({ formulacionId }: { formulacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState(false);
  const ocupado = pendiente || enviada;

  const decidir = (aprobada: boolean) => {
    setError(null);
    if (!aprobada && !comentario.trim()) {
      setError("Escribe qué debe ajustar Hugo.");
      return;
    }
    iniciar(async () => {
      try {
        await revisarFormulacion(
          aprobada ? { formulacionId, aprobada, comentario: comentario || null } : { formulacionId, aprobada, comentario },
        );
        setEnviada(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo registrar la revisión. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="space-y-3">
      <AutoRefresco activo={enviada} cadaMs={1500} />
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Comentario</span>
        <textarea
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          placeholder="Qué ajustar para pedir otra versión, o por qué lo apruebas"
          rows={3}
          maxLength={3000}
          disabled={ocupado}
          className={CAMPO}
        />
      </label>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => decidir(false)}
          disabled={ocupado}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <PencilLine size={14} />
          Pedir ajustes
        </button>
        <button
          type="button"
          onClick={() => decidir(true)}
          disabled={ocupado}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Check size={14} />
          Aprobar documento
        </button>
      </div>
    </div>
  );
}
