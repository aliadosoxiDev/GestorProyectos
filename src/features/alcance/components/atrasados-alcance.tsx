"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import type { PiezaDelAlcance } from "@/db/schema";
import { formatoFechaCorta } from "@/lib/formato";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { darPorRevisado } from "../actions";
import { PIEZAS_DEL_ALCANCE, type Atrasado } from "../domain/atrasados";

/** Lo que se hizo antes del último cambio. No se rehace solo: el equipo lo rehace o lo da por revisado. */
export function AtrasadosAlcance({ proyectoId, atrasados }: { proyectoId: string; atrasados: Atrasado[] }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const revisar = (pieza: PiezaDelAlcance) =>
    iniciar(async () => {
      setError(null);
      await darPorRevisado({ proyectoId, pieza }).catch(() => setError("No se pudo guardar. Inténtalo de nuevo."));
    });
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-slate-200 dark:divide-white/10">
        {atrasados.map(({ pieza, hechoEn }) => {
          const { nombre, carpeta, pieza: dentro } = PIEZAS_DEL_ALCANCE[pieza];
          return (
            <li key={pieza} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0 text-sm">
                <Link href={rutaEscritorio(proyectoId, carpeta, dentro)} className="font-medium text-blue-700 hover:underline dark:text-blue-300">
                  {nombre}
                </Link>
                <span className="block text-xs text-slate-500 dark:text-slate-400">Se hizo el {formatoFechaCorta(hechoEn)}</span>
              </div>
              <button type="button" onClick={() => revisar(pieza)} disabled={pendiente} className={BOTON_AGENTE.discreto}>
                Ya lo revisé
              </button>
            </li>
          );
        })}
      </ul>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
