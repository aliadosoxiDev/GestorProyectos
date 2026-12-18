"use client";

import { useState, useTransition } from "react";
import { FileSignature, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { redactarCertificados } from "../actions";

const BOTON =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/**
 * Lanza la redacción de todos los certificados, con indicaciones opcionales
 * para Hugo (el nombre oficial de la MGA, quién firma, qué corregir).
 */
export function RedactarCertificados({ proyectoId, primeraVez, indicacionesPrevias }: { proyectoId: string; primeraVez: boolean; indicacionesPrevias: string | null }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [indicaciones, setIndicaciones] = useState(indicacionesPrevias ?? "");

  const redactar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await redactarCertificados({ proyectoId, indicaciones: indicaciones.trim() || undefined });
        setAbierto(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar la redacción. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => setAbierto((a) => !a)} className="cursor-pointer text-xs text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200">
          {abierto ? "Ocultar indicaciones" : "Indicaciones para Hugo"}
        </button>
        <button type="button" onClick={redactar} disabled={pendiente} className={BOTON}>
          {primeraVez ? <FileSignature size={14} /> : <RotateCcw size={14} />}
          {pendiente ? "Enviando…" : primeraVez ? "Redactar certificados" : "Volver a redactar"}
        </button>
      </div>
      {abierto && (
        <textarea
          value={indicaciones}
          onChange={(e) => setIndicaciones(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="Por ejemplo: el nombre oficial en la MGA es ... con ID 1897046. El gobernador es ... Usa la matrícula de la matriz de 4 perfiles."
          className={cn(
            "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs outline-none placeholder:text-slate-400",
            "focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:focus:ring-blue-500/20",
          )}
        />
      )}
      {error && <p className="text-right text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}

/** Vuelve a redactar un solo certificado con las indicaciones que ya tenía. */
export function RehacerCertificado({ proyectoId, tipo, indicaciones }: { proyectoId: string; tipo: string; indicaciones: string | null }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const rehacer = () => {
    setError(null);
    iniciar(async () => {
      try {
        await redactarCertificados({ proyectoId, tipos: [tipo], indicaciones: indicaciones ?? undefined });
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar. Intenta de nuevo.");
      }
    });
  };

  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={rehacer}
        disabled={pendiente}
        title="Volver a redactar este certificado"
        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
      >
        <RotateCcw size={12} />
        {pendiente ? "Enviando…" : "Rehacer"}
      </button>
      {error && <span className="mt-1 text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </span>
  );
}
