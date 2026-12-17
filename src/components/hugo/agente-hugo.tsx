"use client";

import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** Piezas comunes de los agentes de etapa (ideador, evaluador, formulador) en el panel derecho de Hugo. */

/** Botones de los agentes: la acción principal, la secundaria, aprobar y la discreta. */
export const BOTON_AGENTE = {
  primario:
    "boton-marca inline-flex cursor-pointer items-center gap-1.5 px-4 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60",
  secundario:
    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10",
  aprobar:
    "inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60",
  discreto:
    "cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/60 disabled:opacity-60 dark:text-slate-400 dark:hover:bg-white/10",
} as const;

export type TonoAgente = "neutro" | "trabajando" | "accion" | "exito" | "alerta" | "error";

/** Aviso de un agente: corrida detenida o fallida. */
export function AvisoAgente({ tono, children }: { tono: "alerta" | "error"; children: ReactNode }) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2 text-xs",
        tono === "alerta"
          ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
          : "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200",
      )}
    >
      <AlertCircle
        size={14}
        className={cn("mt-0.5 shrink-0", tono === "alerta" ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400")}
      />
      <span>{children}</span>
    </p>
  );
}

/** Error de una acción del agente. */
export function ErrorAgente({ children }: { children: ReactNode }) {
  return <p className="text-xs text-rose-700 dark:text-rose-300">{children}</p>;
}
