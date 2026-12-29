"use client";

import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { confirmarCambio, descartarCambio } from "../actions";

/** Los botones de un cambio pendiente. Uno que quedó atrás solo se puede descartar. */
export function ResolverCambio({ proyectoId, cambioId, vigente }: { proyectoId: string; cambioId: string; vigente: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const resolver = (accion: typeof confirmarCambio) =>
    iniciar(async () => {
      setError(null);
      const resultado = await accion({ proyectoId, cambioId });
      if (resultado) setError(resultado.error);
    });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => resolver(descartarCambio)} disabled={pendiente} className={BOTON_AGENTE.discreto}>
          Descartar
        </button>
        {vigente && (
          <button type="button" onClick={() => resolver(confirmarCambio)} disabled={pendiente} className={BOTON_AGENTE.aprobar}>
            {pendiente ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            Confirmar cambio
          </button>
        )}
      </div>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
