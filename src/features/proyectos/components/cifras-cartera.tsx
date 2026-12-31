import { ChartNoAxesColumn } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cifrasDeCartera } from "../domain/cifras";
import type { ProyectoResumen } from "../types";

/** Cuánto se ha radicado y cuánto se ha aprobado, a un clic. Mientras no haya radicados no hay nada que contar. */
export function CifrasCartera({ proyectos }: { proyectos: ProyectoResumen[] }) {
  const { radicados, decididos, aprobados, aprobacion } = cifrasDeCartera(proyectos);
  if (radicados === 0) return null;
  return (
    <Popover>
      <PopoverTrigger
        title="Radicados y aprobación"
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-600 transition-colors outline-none hover:bg-slate-200/60 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-ring dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <ChartNoAxesColumn className="size-4" aria-hidden />
        <span className="sr-only @5xl:not-sr-only">Cifras</span>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-60 p-4 motion-reduce:animate-none">
        <dl className="space-y-3">
          <Cifra titulo="Radicados en total" valor={String(radicados)} />
          {aprobacion !== null && (
            <Cifra
              titulo="Aprobación"
              valor={`${aprobacion} %`}
              detalle={`${aprobados} de ${decididos} con decisión`}
            />
          )}
        </dl>
      </PopoverContent>
    </Popover>
  );
}

function Cifra({ titulo, valor, detalle }: { titulo: string; valor: string; detalle?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-sm">
        {titulo}
        {detalle && <span className="block text-xs text-muted-foreground">{detalle}</span>}
      </dt>
      <dd className="text-lg font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}
