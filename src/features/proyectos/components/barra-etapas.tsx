"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, FileSignature, Lock } from "lucide-react";
import type { EstadoProyecto } from "@/db/schema";
import { cn } from "@/lib/utils";
import { ETAPAS, etapaDe, rutaEtapa } from "../domain/etapas";

/**
 * Pestañas de las etapas en la cabecera del detalle. Las etapas ya recorridas
 * se pueden volver a abrir para consultar lo que se hizo. Las que vienen
 * después de la actual aparecen bloqueadas. Al final, separadas, las secciones
 * que no dependen de la etapa (los certificados de la entidad territorial).
 */
export function BarraEtapas({ proyectoId, estado }: { proyectoId: string; estado: EstadoProyecto }) {
  const ruta = usePathname();
  const actual = ETAPAS.indexOf(etapaDe(estado));

  return (
    // El corrimiento a la izquierda centra el círculo de la primera pestaña en el
    // mismo eje que el color del proyecto y los pasos de la etapa (14 px del borde).
    <nav aria-label="Etapas del proyecto" className="-mb-px -ml-2 border-t border-slate-100 dark:border-white/[0.06]">
      <ol className="flex items-stretch gap-x-1 overflow-x-auto">
        {ETAPAS.map((etapa, i) => {
          const href = rutaEtapa(proyectoId, etapa.id);
          const vista = ruta === href;
          const bloqueada = i > actual;
          const contenido = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular-nums",
                  i < actual && "bg-emerald-600 text-white",
                  i === actual && "bg-blue-600 text-white",
                  bloqueada && "border border-slate-300 text-slate-400 dark:border-white/15 dark:text-slate-500",
                )}
              >
                {i < actual ? <Check size={11} strokeWidth={3} /> : i + 1}
              </span>
              <span className="flex flex-col items-start leading-tight">
                <span className="font-medium">{etapa.titulo}</span>
                <span className="hidden text-xs font-normal text-slate-500 xl:block dark:text-slate-400">{etapa.descripcion}</span>
              </span>
              {bloqueada && <Lock size={12} className="text-slate-400 dark:text-slate-500" aria-label="Bloqueada" />}
            </>
          );
          const clases = cn(
            "flex items-center gap-x-2.5 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
            vista
              ? "border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white"
              : "border-transparent text-slate-600 dark:text-slate-300",
          );

          return (
            <li key={etapa.id}>
              {bloqueada ? (
                <span className={cn(clases, "cursor-not-allowed opacity-60")} title={`Se abre cuando el proyecto llegue a ${etapa.titulo}`}>
                  {contenido}
                </span>
              ) : (
                <Link
                  href={href}
                  aria-current={vista ? "page" : undefined}
                  className={cn(clases, !vista && "hover:border-slate-300 hover:text-slate-900 dark:hover:border-white/20 dark:hover:text-white")}
                >
                  {contenido}
                </Link>
              )}
            </li>
          );
        })}
        <li className="relative ml-2 flex items-stretch pl-2 before:absolute before:inset-y-2.5 before:left-0 before:w-px before:bg-slate-200 dark:before:bg-white/10">
          <PestanaCertificados href={`/proyectos/${proyectoId}/certificados`} vista={ruta === `/proyectos/${proyectoId}/certificados`} />
        </li>
      </ol>
    </nav>
  );
}

/** Pestaña de los certificados: siempre abierta, porque Hugo los redacta con lo que haya en el expediente. */
function PestanaCertificados({ href, vista }: { href: string; vista: boolean }) {
  return (
    <Link
      href={href}
      aria-current={vista ? "page" : undefined}
      className={cn(
        "flex items-center gap-x-2.5 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
        vista
          ? "border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white"
          : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-300 dark:hover:border-white/20 dark:hover:text-white",
      )}
    >
      <FileSignature size={16} aria-hidden="true" className="shrink-0 text-slate-500 dark:text-slate-400" />
      <span className="flex flex-col items-start leading-tight">
        <span className="font-medium">Certificados</span>
        <span className="hidden text-xs font-normal text-slate-500 xl:block dark:text-slate-400">De la entidad territorial</span>
      </span>
    </Link>
  );
}
