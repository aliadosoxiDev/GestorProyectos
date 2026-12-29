import Link from "next/link";
import { formatoFechaCorta } from "@/lib/formato";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { PIEZAS_DEL_ALCANCE, type Atrasado } from "../domain/atrasados";
import { BotonRevisado } from "./boton-revisado";

/** Lo que se hizo antes del último cambio. No se rehace solo: el equipo lo rehace o lo da por revisado. */
export function AtrasadosAlcance({ proyectoId, atrasados }: { proyectoId: string; atrasados: Atrasado[] }) {
  return (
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
            <BotonRevisado proyectoId={proyectoId} pieza={pieza} />
          </li>
        );
      })}
    </ul>
  );
}
