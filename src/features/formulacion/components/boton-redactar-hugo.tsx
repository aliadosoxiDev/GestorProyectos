"use client";

import { useState, useTransition } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import { solicitarFormulacion } from "../actions";

/** Disparo directo de la redacción desde la columna central de Formulación. */
export function BotonRedactarHugo({ proyectoId }: { proyectoId: string }) {
  const espacio = useEspacioProyecto();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const redactar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await solicitarFormulacion({ proyectoId, indicaciones: null });
        espacio?.abrirPanelHugo("agente");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar la redacción. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => espacio?.abrirPanelHugo("agente")}
          disabled={pendiente}
          className={BOTON_AGENTE.secundario}
        >
          Agregar indicaciones
        </button>
        <button
          type="button"
          onClick={redactar}
          disabled={pendiente}
          className="boton-marca inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {pendiente ? "Iniciando…" : "Redactar con Hugo"}
        </button>
      </div>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
