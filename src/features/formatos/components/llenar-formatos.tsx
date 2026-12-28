"use client";

import { useState, useTransition } from "react";
import { FileSpreadsheet, RotateCcw } from "lucide-react";
import { llenarFormatos, rehacerFormato } from "../actions";

/** Lanza el primer llenado de los formatos de la etapa. Los reintentos van formato por formato. */
export function LlenarFormatos({ proyectoId }: { proyectoId: string }) {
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
        <FileSpreadsheet size={14} />
        {pendiente ? "Enviando…" : "Llenar formatos"}
      </button>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}

const MODOS = {
  reintentar: { texto: "Reintentar", ayuda: "Reintentar el llenado de este formato" },
  rehacer: { texto: "Rehacer", ayuda: "Volver a llenar este formato" },
  adelantar: { texto: "Llenar ahora", ayuda: "Llenar un borrador con lo que ya tiene el proyecto" },
  deTodosModos: { texto: "Llenar de todos modos", ayuda: "Llenar otro con Hugo, aparte del que ya está en el expediente" },
} as const;

/** Llena un formato puntual del expediente sin tocar los demás. */
export function RehacerFormato({ proyectoId, formato, modo }: { proyectoId: string; formato: string; modo: keyof typeof MODOS }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const enviar = () => {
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
        onClick={enviar}
        disabled={pendiente}
        title={MODOS[modo].ayuda}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
      >
        {modo === "adelantar" || modo === "deTodosModos" ? <FileSpreadsheet size={13} /> : <RotateCcw size={13} />}
        {pendiente ? "Enviando…" : MODOS[modo].texto}
      </button>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}
