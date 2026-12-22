"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, ChevronRight } from "lucide-react";
import type { EstadoProyecto } from "@/db/schema";
import { cn } from "@/lib/utils";
import { ETAPAS, etapaDe } from "../domain/etapas";
import { rutaEscritorio, ubicacionEn } from "../domain/escritorio";

/**
 * Pie de la cabecera del proyecto: en qué carpeta está la persona, para
 * volver, y en qué etapa va el proyecto. Las etapas no se abren: lo que se
 * trabaja está en las carpetas.
 */
export function AvanceEtapas({ proyectoId, estado }: { proyectoId: string; estado: EstadoProyecto }) {
  const { carpeta, pieza } = ubicacionEn(usePathname());
  const actual = ETAPAS.indexOf(etapaDe(estado));
  const niveles = [
    { titulo: "Escritorio", href: rutaEscritorio(proyectoId) },
    ...(carpeta ? [{ titulo: carpeta.titulo, href: rutaEscritorio(proyectoId, carpeta.id) }] : []),
    ...(carpeta && pieza ? [{ titulo: pieza.titulo, href: rutaEscritorio(proyectoId, carpeta.id, pieza.id) }] : []),
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-slate-100 py-2 dark:border-white/[0.06]">
      <nav aria-label="Ruta en el escritorio" className="min-w-0">
        <ol className="flex flex-wrap items-center gap-x-1 text-sm">
          {niveles.map((n, i) => {
            const aqui = i === niveles.length - 1;
            return (
              <li key={n.href} className="flex items-center gap-x-1">
                {i > 0 && <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-slate-400 dark:text-slate-500" />}
                {aqui ? (
                  <span aria-current="page" className="py-1 font-medium text-slate-900 dark:text-white">
                    {n.titulo}
                  </span>
                ) : (
                  <Link href={n.href} className="rounded py-1 text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-white">
                    {n.titulo}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <ol aria-label="Avance del proyecto" className="flex flex-wrap items-center gap-x-4 text-xs">
        {ETAPAS.map((etapa, i) => (
          <li
            key={etapa.id}
            aria-current={i === actual ? "step" : undefined}
            className={cn(
              "flex items-center gap-x-1.5",
              i === actual ? "font-semibold text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400",
            )}
          >
            {i < actual ? (
              <Check size={13} strokeWidth={3} aria-hidden="true" className="text-emerald-600 dark:text-emerald-400" />
            ) : (
              <span
                aria-hidden="true"
                className={cn("size-2 rounded-full", i === actual ? "bg-blue-600 dark:bg-blue-400" : "border border-slate-400 dark:border-slate-500")}
              />
            )}
            {etapa.titulo}
            {i < actual && <span className="sr-only"> terminada</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
