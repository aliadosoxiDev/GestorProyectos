"use client";

import { DownloadIcon, FileSpreadsheetIcon, FileTextIcon, LibraryIcon, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { hrefBiblioteca, type FiltroBiblioteca } from "../schemas";
import type { ArchivoBiblioteca, GrupoBiblioteca } from "../server/biblioteca";

const ICONOS: Record<string, LucideIcon> = { ".xlsx": FileSpreadsheetIcon };

/**
 * Los archivos de la ART agrupados por su uso. Elegir uno lo abre en el visor;
 * el botón de descarga baja el original tal como lo publicó la ART.
 */
export function ListaBiblioteca({
  grupos,
  total,
  filtro,
  abierto,
  titulo,
}: {
  grupos: GrupoBiblioteca[];
  total: number;
  filtro: FiltroBiblioteca;
  abierto: string | null;
  titulo: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Mientras llega el texto del documento, la fila elegida ya se ve marcada.
  const [elegido, setElegido] = useOptimistic(abierto);

  const abrir = (id: string) =>
    startTransition(() => {
      setElegido(id);
      router.replace(hrefBiblioteca(filtro, id), { scroll: false });
    });

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-4 py-3 dark:border-white/10">
        <LibraryIcon size={15} className="shrink-0 text-slate-700 dark:text-slate-300" />
        <h2 className="min-w-0 flex-1 text-sm font-medium text-slate-800 dark:text-slate-100">{titulo}</h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
          {total} {total === 1 ? "archivo" : "archivos"}
        </span>
      </div>

      {grupos.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">Ningún archivo aplica a este filtro.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/10">
          {grupos.map((g) => (
            <li key={g.categoria}>
              <div className="flex items-center gap-x-3 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5 dark:border-white/10 dark:bg-white/3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{g.nombre}</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{g.descripcion}</p>
                </div>
                <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {g.archivos.length} {g.archivos.length === 1 ? "archivo" : "archivos"}
                </span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-white/10">
                {g.archivos.map((a) => (
                  <Fila key={a.id} archivo={a} elegido={a.id === elegido} onAbrir={() => abrir(a.id)} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Fila({ archivo: a, elegido, onAbrir }: { archivo: ArchivoBiblioteca; elegido: boolean; onAbrir: () => void }) {
  const Icono = ICONOS[a.extension] ?? FileTextIcon;
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-3 transition-colors ${
        elegido ? "bg-blue-50 dark:bg-blue-500/10" : ""
      }`}
    >
      <button type="button" aria-pressed={elegido} onClick={onAbrir} className="flex min-w-0 cursor-pointer items-start gap-x-3 text-left">
        <Icono size={16} className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" />
        <div className="min-w-0">
          <p className="text-sm font-medium leading-snug text-slate-900 dark:text-slate-100">{a.titulo}</p>
          <p className={`mt-1 text-xs leading-snug text-slate-600 dark:text-slate-300 ${elegido ? "" : "line-clamp-2"}`}>
            {a.descripcion}
          </p>
          <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-600 dark:text-slate-300">{a.formato}</span>
            {a.version && <span>Versión {a.version}</span>}
            <span>{a.aplicaA.length > 0 ? `Aplica a ${a.aplicaA.join(", ")}` : "Aplica a todas las modalidades"}</span>
            {a.entregables.length > 0 && <span className="text-blue-700 dark:text-blue-300">Se usa en {a.entregables.join(", ")}</span>}
            <span>Lo leen: {a.lectores.join(", ")}</span>
          </p>
        </div>
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Descargar el original de ${a.titulo}`}
        title={`Descargar original ${a.extension}`}
        render={<a href={`/api/referencia/${a.id}`} />}
        nativeButton={false}
      >
        <DownloadIcon />
      </Button>
    </li>
  );
}
