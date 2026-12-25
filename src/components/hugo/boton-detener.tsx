"use client";

import { useState, useTransition } from "react";
import { Loader2, Square } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "./agente-hugo";

/** Para un trabajo largo de Hugo. `detener` es la Server Action de ese trabajo, con sus datos ya puestos. */
export function BotonDetener({ detener }: { detener: () => Promise<{ error: string } | undefined> }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const alPulsar = () => {
    setError(null);
    iniciar(async () => {
      try {
        const resultado = await detener();
        if (resultado) setError(resultado.error);
      } catch {
        setError("No se pudo detener. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex shrink-0 flex-col items-end gap-1.5">
      <button type="button" onClick={alPulsar} disabled={pendiente} className={BOTON_AGENTE.secundario}>
        {pendiente ? <Loader2 size={13} className="animate-spin" /> : <Square size={11} className="fill-current" />}
        {pendiente ? "Deteniendo" : "Detener"}
      </button>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
