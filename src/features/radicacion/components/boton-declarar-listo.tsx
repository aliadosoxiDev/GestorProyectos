"use client";

import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { declararListoParaRadicar } from "../actions";

/**
 * Declara el proyecto listo para radicar. El servidor vuelve a revisar los
 * controles antes de moverlo. Bloqueado, lo que falta se lee en los controles
 * de encima, cada uno con su **Pedirle a Hugo**.
 */
export function BotonDeclararListo({ proyectoId, bloqueado }: { proyectoId: string; bloqueado: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const declarar = () => {
    setError(null);
    iniciar(async () => {
      try {
        const resultado = await declararListoParaRadicar({ proyectoId });
        if (resultado?.error) setError(resultado.error);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo declarar listo. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button
        type="button"
        onClick={declarar}
        disabled={pendiente || bloqueado}
        className={BOTON_AGENTE.aprobar}
      >
        {pendiente ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
        Declarar listo para radicar
      </button>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
