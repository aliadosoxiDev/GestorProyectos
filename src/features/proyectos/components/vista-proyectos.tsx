"use client";

import { Info, Search, X } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { coincideBusqueda, coincideFiltro, ordenarPorAtencion, type FiltroProyectos } from "../domain/filtros";
import type { ProyectoResumen } from "../types";
import { CarpetasProyectos } from "./carpetas-proyectos";
import { CifrasCartera } from "./cifras-cartera";
import { SelectorVista, type VistaProyectos as ModoVista } from "./selector-vista";
import { TableroProyectos } from "./tablero-proyectos";
import { useMoverProyecto } from "./use-mover-proyecto";

const HUGO = (
  <>
    <OrbeHugo className="hidden size-4 @3xl:block" />
    <span>
      Hugo<span className="sr-only @3xl:not-sr-only"> trabaja en</span>
    </span>
  </>
);

const FILTROS: { id: FiltroProyectos; tono: keyof typeof TONOS; uno: ReactNode; varios: ReactNode; vacio: string }[] = [
  { id: "esperan", tono: "espera", uno: "Te espera", varios: "Te esperan", vacio: "Nada te espera" },
  { id: "vencidos", tono: "vencido", uno: "Vencido", varios: "Vencidos", vacio: "Ningún plazo vencido" },
  { id: "hugo", tono: "neutro", uno: HUGO, varios: HUGO, vacio: "Hugo no trabaja en nada ahora" },
];

/** Una sola fila de controles (qué me espera, buscar y cómo verlo) y la vista elegida. */
export function VistaProyectos({ proyectos: guardados, actual }: { proyectos: ProyectoResumen[]; actual: ModoVista }) {
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<FiltroProyectos | null>(null);

  const filtros = useRef<HTMLDivElement>(null);
  const filtroElegido = useCallback(() => filtros.current?.querySelector<HTMLElement>("[aria-pressed=true]"), []);
  const { proyectos, mover, aviso, setAviso } = useMoverProyecto(guardados, filtroElegido);

  const filtrando = filtro !== null || busqueda.trim() !== "";
  const ordenados = ordenarPorAtencion(proyectos);
  const encontrados = ordenados.filter((p) => coincideBusqueda(p, busqueda));
  const visibles = filtro ? encontrados.filter((p) => coincideFiltro(p, filtro)) : encontrados;

  // Si la búsqueda sí encuentra algo, lo que deja la lista vacía es el filtro.
  const vacioPorFiltro = encontrados.length > 0 && FILTROS.find((f) => f.id === filtro);
  const consulta = busqueda.trim();

  return (
    <>
      <AutoRefresco activo={proyectos.some((p) => coincideFiltro(p, "hugo"))} />
      <div className="@container">
        <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center">
          <div ref={filtros} role="group" aria-label="Filtrar proyectos" className="flex flex-wrap items-center gap-1">
            <Filtro activo={filtro === null} onClick={() => setFiltro(null)} cifra={encontrados.length}>
              Todos
            </Filtro>
            {FILTROS.map(({ id, tono, uno, varios }) => {
              // Sale si en la cartera hay algo de eso, aunque la búsqueda no lo encuentre, y mientras esté elegido, para poder quitarlo.
              if (filtro !== id && !proyectos.some((p) => coincideFiltro(p, id))) return null;
              const cifra = encontrados.filter((p) => coincideFiltro(p, id)).length;
              return (
                <Filtro key={id} activo={filtro === id} onClick={() => setFiltro(filtro === id ? null : id)} cifra={cifra} tono={cifra > 0 ? tono : "neutro"}>
                  {cifra === 1 ? uno : varios}
                </Filtro>
              );
            })}
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 @2xl:justify-end">
            <div className="relative min-w-0 flex-1 @2xl:max-w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" aria-hidden />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar proyecto"
                title="Por nombre, código, entidad o municipio"
                aria-label="Buscar proyectos por nombre, código, entidad o municipio"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-8 pl-9 text-sm text-slate-900 transition-colors outline-none placeholder:text-slate-500 focus:border-cielo-marca focus:ring-2 focus:ring-ring/20 dark:border-white/10 dark:bg-[#121824] dark:text-slate-100 dark:placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:text-slate-400 dark:hover:text-white"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
            </div>
            <CifrasCartera proyectos={proyectos} />
            <SelectorVista actual={actual} />
          </div>
        </div>
      </div>
      <p role="status" className="sr-only">
        {filtrando && (visibles.length === 1 ? "1 proyecto coincide" : `${visibles.length} proyectos coinciden`)}
      </p>

      {visibles.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 pb-24 text-center">
          <div className="space-y-1">
            <p className="font-medium text-slate-900 dark:text-slate-100">{vacioPorFiltro ? vacioPorFiltro.vacio : `Nada coincide con "${consulta}"`}</p>
            {consulta && (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {!vacioPorFiltro
                  ? "Prueba con parte del nombre, el código, la entidad o el municipio."
                  : `Sin este filtro, ${encontrados.length === 1 ? "1 proyecto coincide" : `${encontrados.length} proyectos coinciden`} con "${consulta}".`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setFiltro(null);
              if (!vacioPorFiltro) setBusqueda("");
              // Este botón desaparece: el foco pasa a Todos, que queda elegido.
              filtros.current?.querySelector("button")?.focus();
            }}
            className="h-9 rounded-full border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ring dark:border-white/15 dark:bg-[#151923] dark:text-slate-100 dark:hover:bg-[#1e2432]"
          >
            {vacioPorFiltro ? "Quitar el filtro" : "Ver todos los proyectos"}
          </button>
        </div>
      ) : actual === "carpetas" ? (
        <CarpetasProyectos proyectos={visibles} />
      ) : (
        <TableroProyectos proyectos={ordenados} visibles={visibles} filtrando={filtrando} alMover={mover} alAvisar={setAviso} />
      )}
      {aviso && (
        <div
          role="alert"
          className="sticky bottom-0 z-30 flex max-w-xl items-start gap-2.5 self-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-lg dark:border-white/15 dark:bg-[#171f2e] dark:text-slate-200"
        >
          <Info className="mt-0.5 size-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden />
          <p className="flex-1">{aviso}</p>
          <button
            type="button"
            onClick={() => setAviso(null)}
            aria-label="Cerrar aviso"
            className="rounded p-0.5 text-slate-500 outline-none hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-ring dark:text-slate-400 dark:hover:text-white"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}

/** El color va solo detrás del número. El fondo del botón queda para decir cuál está elegido. */
const TONOS = {
  neutro: "",
  espera: "min-w-5 rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  vencido: "min-w-5 rounded-full bg-red-100 px-1.5 py-0.5 text-red-800 dark:bg-red-400/15 dark:text-red-200",
};

function Filtro({
  activo,
  tono = "neutro",
  cifra,
  onClick,
  children,
}: {
  activo: boolean;
  tono?: keyof typeof TONOS;
  cifra: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1 rounded-lg px-1.5 text-[13px] font-medium whitespace-nowrap text-slate-600 transition-colors outline-none hover:bg-slate-200/60 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-xs aria-pressed:not-focus-visible:ring-1 aria-pressed:not-focus-visible:ring-slate-300 @lg:gap-1.5 @lg:px-2 @3xl:px-2.5 @5xl:px-3 @5xl:text-sm dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white dark:aria-pressed:bg-white/10 dark:aria-pressed:text-white dark:aria-pressed:not-focus-visible:ring-white/20"
    >
      {children}
      <span className={`text-center text-xs font-semibold tabular-nums ${TONOS[tono]}`}>{cifra}</span>
    </button>
  );
}
