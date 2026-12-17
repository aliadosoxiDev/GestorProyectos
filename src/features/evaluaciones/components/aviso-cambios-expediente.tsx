"use client";

import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import type { CambiosExpediente } from "../domain/cambios-expediente";

/** Una línea del aviso con los documentos de un tipo de cambio. */
function Linea({ titulo, nombres }: { titulo: string; nombres: string[] }) {
  if (nombres.length === 0) return null;
  return (
    <li>
      <span className="font-medium">{titulo}:</span> {nombres.join(", ")}
    </li>
  );
}

/**
 * El expediente cambió desde la última evaluación. Con las versiones que leyó
 * dice qué documentos cambiaron y qué requisitos puede afectar. Sin ellas
 * (evaluaciones anteriores), solo avisa. Reevaluar vuelve a leer el
 * expediente completo.
 */
export function AvisoCambiosExpediente({ proyectoId, cambios }: { proyectoId: string; cambios: CambiosExpediente | null }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const reevaluar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await solicitarEvaluacion(proyectoId);
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo iniciar la evaluación. Intenta de nuevo.");
      }
    });
  };

  return (
    <div
      role="status"
      className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p>El expediente cambió después de esta evaluación. Vuelve a evaluar para que el resultado lo tenga en cuenta.</p>
          {cambios && (
            <ul className="space-y-0.5 text-xs">
              <Linea titulo="Documentos nuevos" nombres={cambios.nuevos} />
              <Linea titulo="Con versión nueva" nombres={cambios.actualizados} />
              <Linea titulo="Quitados del expediente" nombres={cambios.eliminados} />
              {cambios.requisitos.length > 0 && (
                <li>
                  <span className="font-medium">Requisitos posiblemente afectados:</span> {cambios.requisitos.join(", ")}
                </li>
              )}
            </ul>
          )}
        </div>
        <Button size="sm" variant="outline" onClick={reevaluar} disabled={pendiente} className="shrink-0">
          {pendiente ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Reevaluar
        </Button>
      </div>
      {error && <p className="text-xs text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}
