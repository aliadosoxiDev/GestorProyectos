"use client";

import { useState, useTransition } from "react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import type { PiezaDelAlcance } from "@/db/schema";
import { darPorRevisado } from "../actions";

/** Da por buena una pieza que se hizo con el alcance anterior: sus cifras no cambian o ya se corrigieron. */
export function BotonRevisado({ proyectoId, pieza }: { proyectoId: string; pieza: PiezaDelAlcance }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const revisar = () =>
    iniciar(async () => {
      setError(null);
      await darPorRevisado({ proyectoId, pieza }).catch(() => setError("No se pudo guardar. Inténtalo de nuevo."));
    });
  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={revisar} disabled={pendiente} className={BOTON_AGENTE.discreto}>
        Ya lo revisé
      </button>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
