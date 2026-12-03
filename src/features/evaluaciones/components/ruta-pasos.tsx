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
        estado === "actual" && "bg-blue-600 text-white ring-4 ring-blue-100",
        estado === "alerta" && "bg-amber-500 text-white ring-4 ring-amber-100",
        estado === "pendiente" && "border border-slate-300 bg-white text-slate-400",
        className,
      )}
    >
      {estado === "hecho" ? <Check size={14} strokeWidth={3} /> : estado === "alerta" ? "!" : numero}
    </span>
  );
}

/** Resumen del flujo arriba del detalle: dónde va el proyecto y acceso directo a cada paso. */
export function RutaPasos({ pasos }: { pasos: readonly Paso[] }) {
  return (
    <nav aria-label="Pasos del expediente">
      <ol className="grid gap-2 sm:grid-cols-3">
        {pasos.map((paso) => (
          <li key={paso.id}>
            <a
              href={`#${paso.id}`}
              aria-current={paso.estado === "actual" ? "step" : undefined}
              className={cn(
                "flex h-full items-center gap-3 rounded-xl border bg-white px-3 py-2.5 transition-colors hover:bg-slate-50",
                paso.estado === "actual" ? "border-blue-200 shadow-sm" : "border-slate-200",
                paso.estado === "alerta" && "border-amber-200",
              )}
            >
              <IndicadorPaso numero={paso.numero} estado={paso.estado} />
              <span className="min-w-0">
                <span
                  className={cn(
                    "block truncate text-sm font-medium",
                    paso.estado === "pendiente" ? "text-slate-500" : "text-slate-900",
                  )}
                >
                  {paso.titulo}
                </span>
                <span
                  className={cn(
                    "block truncate text-xs",
                    paso.estado === "actual" ? "text-blue-700" : paso.estado === "alerta" ? "text-amber-700" : "text-slate-500",
                  )}
                >
                  {paso.detalle}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * Sección numerada de un paso: indicador, título, para qué sirve y su acción
 * principal. Una línea vertical une el indicador con el del paso siguiente y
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
              paso.estado === "hecho" ? "bg-emerald-300" : "bg-slate-200",
            )}
          />
        )}
      </div>
      <div className={cn("min-w-0 flex-1 space-y-4", !ultimo && "pb-12")}>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 pt-0.5">
            <h2 id={`${paso.id}-titulo`} className="text-lg font-semibold leading-tight">
              <span className="sr-only">Paso {paso.numero}. </span>
              {paso.titulo}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">{descripcion}</p>
          </div>
          {accion && <div className="shrink-0">{accion}</div>}
        </div>
        {children}
      </div>
    </section>
  );
}
