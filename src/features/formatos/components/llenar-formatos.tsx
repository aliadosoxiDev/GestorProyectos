"use client";

import { useState, useTransition } from "react";
import { FileSpreadsheet, RotateCcw } from "lucide-react";
import { llenarFormatos, rehacerFormato } from "../actions";

/** Lanza (o repite) el llenado de los formatos con la idea aprobada. */
export function LlenarFormatos({
  proyectoId,
  primeraVez,
  etiqueta,
}: {
  proyectoId: string;
  primeraVez: boolean;
  etiqueta?: string;
}) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const llenar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await llenarFormatos(proyectoId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar el llenado. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={llenar}
        disabled={pendiente}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
      >
        {primeraVez ? <FileSpreadsheet size={14} /> : <RotateCcw size={14} />}
        {pendiente ? "Enviando…" : primeraVez ? "Llenar formatos" : (etiqueta ?? "Volver a llenar formatos")}
      </button>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}

/** Vuelve a llenar un formato puntual del expediente sin tocar los demás. */
export function RehacerFormato({ proyectoId, formato, fallido }: { proyectoId: string; formato: string; fallido: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const reintentar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await rehacerFormato({ proyectoId, formato });
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo reintentar. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={reintentar}
        disabled={pendiente}
        title={fallido ? "Reintentar el llenado de este formato" : "Volver a llenar este formato"}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
      >
        <RotateCcw size={13} />
        {pendiente ? "Enviando…" : fallido ? "Reintentar" : "Rehacer"}
      </button>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}
