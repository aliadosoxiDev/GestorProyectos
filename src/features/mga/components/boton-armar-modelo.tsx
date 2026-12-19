"use client";

import { useState, useTransition } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { actualizarModeloMga } from "../actions";

/** Arma el modelo o lo vuelve a armar con las fuentes vigentes. Conserva ids y lo que una persona fijó. */
export function BotonArmarModelo({ proyectoId, primeraVez }: { proyectoId: string; primeraVez: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const armar = () => {
    setError(null);
    iniciar(async () => {
      try {
        const resultado = await actualizarModeloMga({ proyectoId });
        if (resultado?.error) setError(resultado.error);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo armar el modelo. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button type="button" onClick={armar} disabled={pendiente} className={BOTON_AGENTE.secundario}>
        {pendiente ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
        {primeraVez ? "Armar el modelo" : "Volver a armar"}
      </button>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
