"use client";

import { useState, useTransition } from "react";
import { Loader2, RotateCcw, Sparkles } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { armarPresupuesto } from "../actions";

/** Pide a Hugo que arme el presupuesto y el cronograma, o que los vuelva a armar. */
export function BotonArmarPresupuesto({ proyectoId, rearmar }: { proyectoId: string; rearmar: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const armar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await armarPresupuesto(proyectoId);
      } catch {
        setError("No se pudo pedir a Hugo que lo arme. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={armar} disabled={pendiente} className={rearmar ? BOTON_AGENTE.secundario : BOTON_AGENTE.primario}>
        {pendiente ? <Loader2 size={14} className="animate-spin" /> : rearmar ? <RotateCcw size={14} /> : <Sparkles size={14} />}
        {pendiente ? "Pidiendo…" : rearmar ? "Volver a armar" : "Armar con Hugo"}
      </button>
      {rearmar && !pendiente && <span className="text-[11px] text-slate-500 dark:text-slate-400">Lo que cambiaste a mano se conserva</span>}
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
