import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EstadoPaso, Paso } from "../pasos";

/** Círculo del paso: número, chulo si está listo o signo si pide atención. */
export function IndicadorPaso({ numero, estado, className }: { numero: number; estado: EstadoPaso; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums",
        estado === "hecho" && "bg-emerald-600 text-white",
        estado === "actual" && "bg-blue-600 text-white ring-4 ring-blue-100 dark:ring-blue-500/25",
        estado === "alerta" && "bg-amber-500 text-white ring-4 ring-amber-100 dark:ring-amber-500/25",
        estado === "pendiente" && "border border-slate-300 bg-white text-slate-400 dark:border-white/15 dark:bg-[#121824] dark:text-slate-500",
        className,
      )}
    >
      {estado === "hecho" ? <Check size={14} strokeWidth={3} /> : estado === "alerta" ? "!" : numero}
    </span>
  );
}

/**
 * Sección numerada de un paso: indicador, título con su estado, para qué
 * sirve y su acción principal. Es la única vista del flujo en el detalle. Una línea vertical une el indicador con el del paso siguiente y
 * se pinta de verde cuando el paso ya está listo.
 */
export function SeccionPaso({
  paso,
  descripcion,
  accion,
  ultimo = false,
  children,
}: {
  paso: Paso;
  descripcion: string;
  accion?: ReactNode;
  /** El último paso no lleva línea hacia abajo. */
  ultimo?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={paso.id} aria-labelledby={`${paso.id}-titulo`} className="flex scroll-mt-6 gap-x-3 sm:gap-x-4">
      <div className="flex flex-col items-center" aria-hidden="true">
        <IndicadorPaso numero={paso.numero} estado={paso.estado} />
        {!ultimo && (
          <span
            className={cn(
              "my-2 w-0.5 flex-1 rounded-full",
              paso.estado === "hecho" ? "bg-emerald-600" : "bg-slate-200 dark:bg-white/10",
            )}
          />
        )}
      </div>
      <div className={cn("min-w-0 flex-1 space-y-4", !ultimo && "pb-12")}>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 pt-0.5">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h2 id={`${paso.id}-titulo`} className="text-lg font-semibold leading-tight">
                <span className="sr-only">Paso {paso.numero}. </span>
                {paso.titulo}
              </h2>
              <span
                className={cn(
                  "text-sm font-medium",
                  paso.estado === "hecho" && "text-emerald-700 dark:text-emerald-400",
                  paso.estado === "actual" && "text-blue-700 dark:text-blue-400",
                  paso.estado === "alerta" && "text-amber-700 dark:text-amber-400",
                  paso.estado === "pendiente" && "text-slate-500 dark:text-slate-400",
                )}
              >
                {paso.detalle}
              </span>
            </div>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{descripcion}</p>
          </div>
          {accion && <div className="shrink-0">{accion}</div>}
        </div>
        {children}
      </div>
    </section>
  );
}
