"use client";

import { useState, useTransition } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { ErrorAgente } from "@/components/hugo/agente-hugo";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";

/** Disparo directo de la evaluación desde la columna central de la etapa. */
export function BotonEvaluarHugo({ proyectoId }: { proyectoId: string }) {
  const espacio = useEspacioProyecto();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const evaluar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await solicitarEvaluacion(proyectoId, { forzar: false });
        espacio?.abrirPanelHugo("agente");
      } catch {
        setError("No se pudo iniciar la evaluación. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={evaluar}
        disabled={pendiente}
        className="boton-marca inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
        {pendiente ? "Iniciando…" : "Evaluar completitud"}
      </button>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
