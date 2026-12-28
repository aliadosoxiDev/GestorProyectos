"use client";

import { Info, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ThoughtLine } from "@/components/ui/thought-line";
import { coincideFiltroMetrica, type FiltroMetrica } from "../domain/metricas";
import type { ProyectoResumen } from "../types";
import { CarpetasProyectos } from "./carpetas-proyectos";
import { MetricasProyectos } from "./metricas-proyectos";
import { SelectorVista, type VistaProyectos as ModoVista } from "./selector-vista";
import { TableroProyectos } from "./tablero-proyectos";

const ETIQUETA_FILTRO: Record<FiltroMetrica, string> = {
  activos: "Proyectos activos",
  revision: "Esperan revisión humana",
  radicados: "Radicados",
  decididos: "Decididos",
};

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function coincideBusqueda(proyecto: ProyectoResumen, consulta: string): boolean {
  const termino = normalizar(consulta);
  if (!termino) return true;
  const campos = [
    proyecto.nombre,
    proyecto.nombreCorto ?? "",
    proyecto.bpin ?? "",
    proyecto.idMga ?? "",
    proyecto.entidad ?? "",
    proyecto.departamento ?? "",
    ...(proyecto.municipios ?? []),
    ...(proyecto.otrosTerritorios ?? []).flatMap((t) => [t.departamento, t.entidad ?? "", ...t.municipios]),
  ];
  return campos.some((valor) => normalizar(valor).includes(termino));
}

/** Orquesta las métricas interactivas, la barra de búsqueda y la vista elegida. */
export function VistaProyectos({ proyectos, actual }: { proyectos: ProyectoResumen[]; actual: ModoVista }) {
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<FiltroMetrica | null>(null);
  const [filtroHugo, setFiltroHugo] = useState<"trabajando" | "esperando_respuesta" | null>(null);

  const hugoTrabajando = useMemo(
    () => proyectos.filter((p) => p.actividadHugo?.estado === "trabajando").length,
    [proyectos],
  );
  const hugoPreguntas = useMemo(
    () => proyectos.filter((p) => p.actividadHugo?.estado === "esperando_respuesta").length,
    [proyectos],
  );

  const filtrados = useMemo(
    () =>
      proyectos.filter((p) => {
        if (filtro && !coincideFiltroMetrica(p, filtro)) return false;
        if (filtroHugo && p.actividadHugo?.estado !== filtroHugo) return false;
        return coincideBusqueda(p, busqueda);
      }),
    [proyectos, filtro, filtroHugo, busqueda],
  );

  const hayFiltros = Boolean(filtro || filtroHugo || busqueda.trim());

  const limpiar = () => {
    setFiltro(null);
    setFiltroHugo(null);
    setBusqueda("");
  };

  return (
    <>
      <AutoRefresco activo={hugoTrabajando > 0} />
      <MetricasProyectos proyectos={proyectos} filtroActivo={filtro} onSeleccionarFiltro={setFiltro} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SelectorVista actual={actual} />
          {actual === "tablero" && (
            <Popover>
              <PopoverTrigger
                aria-label="Reglas de movimiento en el tablero"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:border-white/10 dark:bg-[#121824] dark:text-slate-300 dark:hover:border-white/20 dark:hover:text-white"
              >
                <Info className="size-3.5 text-slate-400 dark:text-slate-500" aria-hidden />
                <span className="hidden sm:inline">Flujo automático</span>
              </PopoverTrigger>
              <PopoverContent side="bottom" align="start">
                <p className="font-medium text-slate-900 dark:text-slate-100">Movimientos en el tablero</p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  La evaluación y la revisión humana las mueve el flujo de evaluación. Esos proyectos no se arrastran a mano.
                </p>
              </PopoverContent>
            </Popover>
          )}
          {hugoTrabajando > 0 && (
            <button
              type="button"
              aria-pressed={filtroHugo === "trabajando"}
              onClick={() => setFiltroHugo((v) => (v === "trabajando" ? null : "trabajando"))}
              title="Mostrar solo los proyectos donde Hugo está trabajando"
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                filtroHugo === "trabajando"
                  ? "border-azul-marca bg-blue-50 text-azul-marca ring-2 ring-azul-marca/15 dark:border-azul-claro-marca dark:bg-azul-claro-marca/12 dark:text-azul-claro-marca dark:ring-azul-claro-marca/20"
                  : "border-blue-200/90 bg-white text-slate-700 ring-1 ring-blue-500/10 hover:border-blue-300 hover:bg-blue-50/40 dark:border-blue-400/25 dark:bg-[#121824] dark:text-slate-200 dark:ring-blue-400/10 dark:hover:border-blue-400/40"
              }`}
            >
              <OrbeHugo className="size-4" />
              <ThoughtLine
                label={hugoTrabajando === 1 ? "Hugo trabaja en 1 proyecto" : `Hugo trabaja en ${hugoTrabajando} proyectos`}
                working
                glyph="none"
                showTimer={false}
                collapsible={false}
                fontSize={12}
                className="text-current"
              />
            </button>
          )}
          {hugoPreguntas > 0 && (
            <button
              type="button"
              aria-pressed={filtroHugo === "esperando_respuesta"}
              onClick={() => setFiltroHugo((v) => (v === "esperando_respuesta" ? null : "esperando_respuesta"))}
              title="Mostrar solo los proyectos donde Hugo espera tus respuestas"
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                filtroHugo === "esperando_respuesta"
                  ? "border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20 dark:border-amber-400 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-400/25"
                  : "border-amber-300/80 bg-amber-50/50 text-amber-900 hover:border-amber-400 hover:bg-amber-50 dark:border-amber-500/35 dark:bg-amber-500/[0.08] dark:text-amber-200 dark:hover:border-amber-400/55"
              }`}
            >
              <OrbeHugo className="size-4" />
              <span>{hugoPreguntas === 1 ? "Hugo tiene preguntas (1)" : `Hugo tiene preguntas (${hugoPreguntas})`}</span>
            </button>
          )}
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
          {filtroHugo && (
            <button
              type="button"
              onClick={() => setFiltroHugo(null)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-azul-marca/30 bg-blue-50 px-2.5 text-xs font-medium text-azul-marca transition-colors hover:bg-blue-100/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:border-azul-claro-marca/30 dark:bg-azul-claro-marca/12 dark:text-azul-claro-marca dark:hover:bg-azul-claro-marca/20"
            >
              <span>{filtroHugo === "trabajando" ? "Hugo trabajando" : "Hugo tiene preguntas"}</span>
              <X className="size-3.5" aria-hidden />
              <span className="sr-only">Quitar filtro de Hugo</span>
            </button>
          )}
          {filtro && (
            <button
              type="button"
              onClick={() => setFiltro(null)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-azul-marca/30 bg-blue-50 px-2.5 text-xs font-medium text-azul-marca transition-colors hover:bg-blue-100/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:border-azul-claro-marca/30 dark:bg-azul-claro-marca/12 dark:text-azul-claro-marca dark:hover:bg-azul-claro-marca/20"
            >
              <span>{ETIQUETA_FILTRO[filtro]}</span>
              <X className="size-3.5" aria-hidden />
              <span className="sr-only">Quitar filtro</span>
            </button>
          )}

          <div className="relative min-w-64 flex-1 sm:w-80 sm:flex-initial">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" aria-hidden />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar proyecto, código o entidad"
              aria-label="Buscar proyectos"
              className={`h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-colors outline-none focus:border-cielo-marca focus:ring-2 focus:ring-ring/20 dark:border-white/10 dark:bg-[#121824] dark:text-slate-100 dark:placeholder:text-slate-500 [&::-webkit-search-cancel-button]:hidden ${
                busqueda ? "pr-8" : "pr-3"
              }`}
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda("")}
                aria-label="Limpiar búsqueda"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:text-slate-500 dark:hover:text-slate-200"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>
        </div>
      </div>

      {filtrados.length === 0 && hayFiltros ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-slate-300 bg-white/60 p-10 text-center dark:border-white/15 dark:bg-white/[0.02]">
          <p className="text-sm text-slate-600 dark:text-slate-300">Ningún proyecto coincide con los filtros actuales.</p>
          <button
            type="button"
            onClick={limpiar}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:border-white/15 dark:bg-[#151d2c] dark:text-slate-200 dark:hover:bg-white/10"
          >
            Mostrar todos los proyectos
          </button>
        </div>
      ) : actual === "carpetas" ? (
        <CarpetasProyectos proyectos={filtrados} />
      ) : (
        <TableroProyectos proyectos={filtrados} />
      )}
    </>
  );
}
