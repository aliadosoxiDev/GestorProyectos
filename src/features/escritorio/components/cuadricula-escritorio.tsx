import Link from "next/link";
import { FileText } from "lucide-react";
import type { ColorProyecto } from "@/db/schema";
import { COLORES_PROYECTO } from "@/features/proyectos/domain/colores";
import { cn } from "@/lib/utils";
import type { EstadoEscritorio } from "../domain/estados";

type Elemento = EstadoEscritorio & { id: string; titulo: string; href: string };

const PUNTO: Record<EstadoEscritorio["estado"], string> = {
  hecho: "bg-emerald-600 dark:bg-emerald-400",
  actual: "bg-blue-600 dark:bg-blue-400",
  alerta: "bg-amber-500 dark:bg-amber-400",
  pendiente: "bg-slate-300 dark:bg-slate-600",
};

/** Lo que está en curso o pide atención resalta. Lo que no ha empezado queda atrás. */
const DETALLE: Record<EstadoEscritorio["estado"], string> = {
  hecho: "text-slate-600 dark:text-slate-300",
  actual: "font-medium text-slate-900 dark:text-white",
  alerta: "font-medium text-slate-900 dark:text-white",
  pendiente: "text-slate-500 dark:text-slate-400",
};

/** Con el color del proyecto si ya hay algo adentro. Gris si no ha empezado. */
function Carpeta({ color, vacia }: { color: ColorProyecto; vacia: boolean }) {
  const { fondo, frente } = COLORES_PROYECTO[color];
  return (
    <svg viewBox="0 0 40 32" className="h-8 w-10" aria-hidden="true">
      <path d="M2 6a3 3 0 0 1 3-3h9.5l4 4H35a3 3 0 0 1 3 3v4H2z" {...(vacia ? { className: "fill-slate-300 dark:fill-slate-600" } : { fill: fondo })} />
      <path d="M2 11h36v16a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" {...(vacia ? { className: "fill-slate-200 dark:fill-slate-700" } : { fill: frente })} />
    </svg>
  );
}

/** Las carpetas del escritorio, o lo que hay dentro de una, cada una con lo que le falta. */
export function CuadriculaEscritorio({ elementos, color, etiqueta }: { elementos: Elemento[]; color?: ColorProyecto; etiqueta: string }) {
  return (
    <ul aria-label={etiqueta} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,12.5rem),1fr))] gap-3">
      {elementos.map((e) => (
        <li key={e.id}>
          <Link
            href={e.href}
            className={cn(
              "flex h-full min-h-32 flex-col rounded-2xl border p-4 transition-colors",
              e.estado === "pendiente"
                ? "border-slate-200 hover:border-slate-300 hover:bg-white dark:border-white/[0.07] dark:hover:border-white/15 dark:hover:bg-[#121824]"
                : "border-slate-200 bg-white shadow-sm hover:border-slate-300 hover:bg-slate-50 dark:border-white/15 dark:bg-[#121824] dark:hover:border-white/25 dark:hover:bg-[#171f2e]",
            )}
          >
            {color ? <Carpeta color={color} vacia={e.estado === "pendiente"} /> : <FileText size={26} strokeWidth={1.5} aria-hidden="true" className="text-slate-400 dark:text-slate-500" />}
            <span
              className={cn(
                "mt-3 text-sm leading-snug font-semibold",
                e.estado === "pendiente" ? "text-slate-600 dark:text-slate-400" : "text-slate-900 dark:text-slate-100",
              )}
            >
              {e.titulo}
            </span>
            <span className={cn("mt-1 flex items-start gap-x-2 text-[13px] leading-snug", DETALLE[e.estado])}>
              <span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", PUNTO[e.estado])} />
              {e.detalle}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function CargaCuadricula() {
  return (
    <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,12.5rem),1fr))] gap-3">
      <span className="sr-only">Cargando carpetas</span>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="min-h-32 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#121824]" />
      ))}
    </div>
  );
}
