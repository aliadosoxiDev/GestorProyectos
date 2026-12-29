"use client";

import { FolderIcon } from "lucide-react";
import Link from "next/link";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { formatoFechaCorta } from "@/lib/formato";
import { ORIGENES, type CategoriaBiblioteca, type OrigenBiblioteca } from "../domain/categorias";
import { archivosRecientes } from "../domain/recientes";
import { hrefDocumentoBiblioteca, type FiltroBiblioteca } from "../schemas";
import type { ArchivoBiblioteca } from "../server/biblioteca";
import { AvisosArchivo, cantidadArchivos, type CarpetaDrive } from "./tarjeta-archivo-drive";

const RECIENTES = 6;
const ORDEN_ORIGENES = Object.keys(ORIGENES) as OrigenBiblioteca[];

/**
 * Lo que guarda cada carpeta, en pocas palabras para la portada. No se acortan
 * las descripciones de `domain/categorias.ts`: Hugo las usa para clasificar.
 */
const RESUMENES: Record<CategoriaBiblioteca, string> = {
  normativa: "Manuales, decreto y guías de la ART",
  listas: "Requisitos por fase y opción",
  plantillas: "Formatos para diligenciar el expediente",
  aprobados: "Proyectos viabilizados de otras firmas",
  observaciones: "Subsanaciones de los ministerios y la ART",
  precios: "Precios unitarios y acuerdos marco",
  propios: "Proyectos que formuló la firma",
  certificados: "Certificados para firma de la entidad territorial",
  diagnosticos: "Encuestas de diagnóstico y expedientes de ejemplo",
  conceptos: "Conceptos de asesores y notas del equipo",
};

const COLOR_ICONO: Record<OrigenBiblioteca, string> = {
  externa: "bg-slate-200/75 text-slate-600 dark:bg-white/10 dark:text-slate-300",
  propia: "bg-blue-100/80 text-azul-marca dark:bg-blue-500/15 dark:text-azul-claro-marca",
};

/** Columnas según cuántas carpetas tienen archivos, para que los dos orígenes queden de alto parecido. */
function columnas(origen: OrigenBiblioteca, llenas: number) {
  if (origen === "externa") return `@md:grid-cols-2 ${llenas > 4 ? "@7xl:grid-cols-3" : ""}`;
  return `@md:grid-cols-2 @4xl:grid-cols-1 ${llenas > 2 ? "@7xl:grid-cols-2" : ""}`;
}

/**
 * La entrada de la biblioteca: los dos orígenes a la misma altura, cada uno con
 * sus carpetas (las vacías al final, en pequeño), y lo último que llegó.
 */
export function RaizBiblioteca({
  carpetas,
  archivos,
  filtro,
}: {
  carpetas: (CarpetaDrive & { clave: CategoriaBiblioteca })[];
  archivos: ArchivoBiblioteca[];
  filtro: FiltroBiblioteca;
}) {
  return (
    <div className="@container space-y-8">
      <div className="grid gap-x-6 gap-y-7 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {ORDEN_ORIGENES.map((origen) => {
          const delOrigen = carpetas.filter((c) => c.origen === origen);
          const llenas = delOrigen.filter((c) => c.cantidad > 0);
          const vacias = delOrigen.filter((c) => c.cantidad === 0);
          return (
            <section key={origen} aria-labelledby={`carpetas-${origen}`} className="flex min-w-0 flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id={`carpetas-${origen}`} className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {ORIGENES[origen].nombre}
                </h2>
                <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {cantidadArchivos(llenas.reduce((suma, c) => suma + c.cantidad, 0))}
                </span>
              </div>
              {llenas.length > 0 && (
                <div className={`grid flex-1 auto-rows-fr grid-cols-1 gap-2.5 ${columnas(origen, llenas.length)}`}>
                  {llenas.map((c) => (
                    <CarpetaConArchivos key={c.clave} carpeta={c} resumen={RESUMENES[c.clave]} />
                  ))}
                </div>
              )}
              {vacias.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
                  {vacias.map((c) => (
                    <CarpetaVacia key={c.clave} carpeta={c} />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {archivos.length > 0 && <Recientes archivos={archivos} filtro={filtro} />}
    </div>
  );
}

function CarpetaConArchivos({ carpeta: c, resumen }: { carpeta: CarpetaDrive; resumen: string }) {
  return (
    <button
      type="button"
      onClick={c.abrir}
      className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-slate-200/90 bg-white px-3.5 py-3 text-left transition-all hover:border-slate-300 hover:bg-[#f3f6fc] hover:shadow-2xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:border-white/10 dark:bg-[#121824] dark:hover:border-white/20 dark:hover:bg-[#192234]"
    >
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${COLOR_ICONO[c.origen]}`}>
        <FolderIcon className="size-4.5 fill-current" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="text-[13.5px] font-medium text-slate-800 dark:text-slate-100">{c.nombre}</span>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${COLOR_ICONO[c.origen]}`}>
            {c.cantidad}
            <span className="sr-only"> {c.cantidad === 1 ? "archivo" : "archivos"}</span>
          </span>
        </span>
        <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">{resumen}</span>
      </span>
    </button>
  );
}

/** Pequeña pero a la vista: se abre para subir, y ahí se lee qué guarda. */
function CarpetaVacia({ carpeta: c }: { carpeta: CarpetaDrive }) {
  return (
    <button
      type="button"
      onClick={c.abrir}
      className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-left text-xs transition-colors hover:border-slate-400 hover:bg-[#f3f6fc] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:border-white/20 dark:hover:border-white/35 dark:hover:bg-white/5"
    >
      <FolderIcon className="size-4 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden />
      <span className="min-w-0 flex-1 font-medium text-slate-600 dark:text-slate-300">{c.nombre}</span>
      <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">{c.conSubcarpetas ? "Sin archivos" : "Vacía"}</span>
    </button>
  );
}

const FILA_RECIENTE = "@3xl:grid-cols-[1.25rem_minmax(0,1fr)_12rem_6rem_3.5rem]";

function Recientes({ archivos, filtro }: { archivos: ArchivoBiblioteca[]; filtro: FiltroBiblioteca }) {
  return (
    <section aria-labelledby="archivos-recientes" className="space-y-3">
      <h2 id="archivos-recientes" className="text-sm font-semibold text-slate-800 dark:text-slate-100">
        Agregados o actualizados hace poco
      </h2>
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-white/10 dark:bg-[#121824]">
        <div
          aria-hidden
          className={`hidden gap-x-4 border-b border-slate-200/80 px-4 py-2.5 text-xs font-medium text-slate-500 @3xl:grid dark:border-white/10 dark:text-slate-400 ${FILA_RECIENTE}`}
        >
          <span className="col-span-2">Documento</span>
          <span>Carpeta</span>
          <span>Origen</span>
          <span className="text-right">Fecha</span>
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-white/6">
          {archivosRecientes(archivos, RECIENTES).map((a) => (
            <li key={a.id}>
              <Link
                href={hrefDocumentoBiblioteca(a.id, filtro)}
                className={`grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 text-xs text-slate-500 transition-colors hover:bg-[#f3f6fc] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset dark:text-slate-400 dark:hover:bg-white/5 ${FILA_RECIENTE}`}
              >
                <IconoDocumento nombre={a.archivo} className="size-5" />
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="line-clamp-2 text-[13.5px] font-medium text-slate-800 dark:text-slate-100">{a.titulo}</span>
                  <AvisosArchivo archivo={a} compacto />
                </span>
                <span className="col-start-2 row-start-2 flex min-w-0 flex-wrap gap-x-3 @3xl:contents">
                  <span>{a.categoriaNombre}</span>
                  <span className={a.origen === "propia" ? "text-azul-marca dark:text-azul-claro-marca" : ""}>
                    {a.origen === "propia" ? "Aliados Oxi" : "Externo"}
                  </span>
                </span>
                <span className="col-start-3 row-start-1 text-right tabular-nums @3xl:col-start-5">
                  {a.fecha && formatoFechaCorta(a.fecha)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
