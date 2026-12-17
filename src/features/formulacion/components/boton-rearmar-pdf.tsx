"use client";

import { useState, useTransition } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { rearmarPdfFormulacion } from "../actions";

/** Vuelve a pedir el PDF que no se pudo armar después de un cambio de Hugo en su sitio. */
export function BotonRearmarPdf({ proyectoId, formulacionId }: { proyectoId: string; formulacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const rearmar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await rearmarPdfFormulacion({ proyectoId, formulacionId });
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo volver a armar el PDF. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button type="button" onClick={rearmar} disabled={pendiente} className={BOTON_AGENTE.secundario}>
        {pendiente ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
        Solicitar validación y PDF
      </button>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
