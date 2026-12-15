"use client";

import { ArrowDownIcon, ArrowUpIcon, DownloadIcon, FolderIcon } from "lucide-react";
import Link from "next/link";
import { IconoDocumento } from "@/components/icono-documento";
import { Button } from "@/components/ui/button";
import type { CategoriaBiblioteca } from "../categorias";
import { hrefDocumentoBiblioteca, type FiltroBiblioteca, type OrdenBiblioteca } from "../schemas";
import type { ArchivoBiblioteca, GrupoBiblioteca } from "../server/biblioteca";
import { MODALIDAD_CORTA } from "./selector-biblioteca";
import { EstadoArchivoBadge, MenuArchivo, estadoTarjeta } from "./tarjeta-archivo-drive";

/**
 * Vista de tabla compacta al estilo de Google Drive: carpetas arriba (cuando se
 * está fuera de una categoría) y archivos abajo con ordenamiento por nombre.
 */
export function VistaListaDrive({
  carpetas,
  archivos,
  filtro,
  orden,
  mostrarColumnaCarpeta,
  admin,
  onAlternarOrden,
  onAbrirCarpeta,
  onEditar,
  onRetirado,
}: {
  carpetas: GrupoBiblioteca[];
  archivos: ArchivoBiblioteca[];
  filtro: FiltroBiblioteca;
  orden: OrdenBiblioteca;
  mostrarColumnaCarpeta: boolean;
  admin: boolean;
  onAlternarOrden: () => void;
  onAbrirCarpeta: (categoria: CategoriaBiblioteca) => void;
  onEditar: (archivo: ArchivoBiblioteca) => void;
  onRetirado: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-white/10 dark:bg-[#121824]">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200/80 text-xs font-medium text-slate-500 dark:border-white/10 dark:text-slate-400">
              <th className="py-2.5 pr-3 pl-4">
                <button
                  type="button"
                  onClick={onAlternarOrden}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <span>Nombre</span>
                  {orden === "asc" ? <ArrowUpIcon className="size-3.5" /> : <ArrowDownIcon className="size-3.5" />}
                </button>
              </th>
              {mostrarColumnaCarpeta && <th className="hidden px-3 py-2.5 md:table-cell">Carpeta</th>}
              <th className="hidden px-3 py-2.5 lg:table-cell">Alcance</th>
              <th className="hidden w-28 px-3 py-2.5 sm:table-cell">Formato</th>
              <th className="w-20 py-2.5 pr-3 pl-2 text-right">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-white/6">
            {carpetas.map((g) => (
              <tr
                key={`carpeta-${g.categoria}`}
                onClick={() => onAbrirCarpeta(g.categoria)}
                className="group cursor-pointer transition-colors hover:bg-[#f3f6fc] dark:hover:bg-white/5"
              >
                <td className="py-2.5 pr-3 pl-4">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                        g.origen === "propia"
                          ? "bg-blue-50 text-azul-marca dark:bg-blue-500/15 dark:text-azul-claro-marca"
                          : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"
                      }`}
                    >
                      <FolderIcon className="size-4 fill-current" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-slate-900 dark:text-slate-100">
                        {g.nombre}
                      </p>
                      <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">
                        {g.descripcion}
                      </p>
                    </div>
                  </div>
                </td>
                {mostrarColumnaCarpeta && (
                  <td className="hidden px-3 py-2.5 text-xs text-slate-500 md:table-cell dark:text-slate-400">
                    {g.origen === "propia" ? "Aliados Oxi" : "Normativa y externos"}
                  </td>
                )}
                <td className="hidden px-3 py-2.5 text-xs tabular-nums text-slate-500 lg:table-cell dark:text-slate-400">
                  {g.archivos.length === 0
                    ? "Vacía"
                    : `${g.archivos.length} ${g.archivos.length === 1 ? "archivo" : "archivos"}`}
                </td>
                <td className="hidden px-3 py-2.5 text-xs text-slate-500 sm:table-cell dark:text-slate-400">
                  Carpeta
                </td>
                <td className="py-2.5 pr-3 pl-2 text-right text-xs font-medium text-slate-400 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-200">
                  Abrir
                </td>
              </tr>
            ))}

            {archivos.map((a) => {
              const href = hrefDocumentoBiblioteca(a.id, filtro);
              const estado = estadoTarjeta(a);
              const etiquetas = a.aplicaA.map((item) => MODALIDAD_CORTA[item] ?? item);
              const visibles = etiquetas.slice(0, 2);
              const sobrantes = etiquetas.length - visibles.length;

              return (
                <tr
                  key={a.id}
                  className={`group transition-colors hover:bg-[#f3f6fc] dark:hover:bg-white/5 ${
                    estado === "ubicando" ? "bg-blue-50/40 dark:bg-blue-950/15" : ""
                  }`}
                >
                  <td className="max-w-0 py-2.5 pr-3 pl-4">
                    <Link href={href} className="flex items-center gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 ring-1 ring-slate-200/70 dark:bg-white/5 dark:ring-white/10">
                        <IconoDocumento nombre={a.archivo} className="size-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13.5px] font-medium text-slate-900 dark:text-slate-100">
                            {a.titulo}
                          </span>
                          <EstadoArchivoBadge estado={estado} />
                        </div>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">{a.descripcion}</p>
                      </div>
                    </Link>
                  </td>

                  {mostrarColumnaCarpeta && (
                    <td className="hidden px-3 py-2.5 md:table-cell">
                      <button
                        type="button"
                        onClick={() => onAbrirCarpeta(a.categoria)}
                        className="inline-flex max-w-44 cursor-pointer items-center gap-1.5 rounded-md bg-slate-100/80 px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/80 hover:text-slate-900 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/15 dark:hover:text-white"
                      >
                        <FolderIcon className="size-3 shrink-0 fill-current text-slate-400 dark:text-slate-500" />
                        <span className="truncate">{a.categoriaNombre}</span>
                      </button>
                    </td>
                  )}

                  <td className="hidden px-3 py-2.5 lg:table-cell">
                    {visibles.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1">
                        {visibles.map((etiqueta) => (
                          <span
                            key={etiqueta}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-white/8 dark:text-slate-300"
                          >
                            {etiqueta}
                          </span>
                        ))}
                        {sobrantes > 0 && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-500 dark:bg-white/8 dark:text-slate-400">
                            +{sobrantes}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-slate-500">General</span>
                    )}
                  </td>

                  <td className="hidden px-3 py-2.5 text-xs text-slate-600 sm:table-cell dark:text-slate-300">
                    <div className="flex flex-col">
                      <span className="font-medium">{a.formato}</span>
                      {a.version && <span className="text-[11px] text-slate-400 dark:text-slate-500">{a.version}</span>}
                    </div>
                  </td>

                  <td className="py-2.5 pr-3 pl-2">
                    <div className="flex items-center justify-end gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Descargar el original de ${a.titulo}`}
                        title={`Descargar original ${a.extension}`}
                        render={<a href={`/api/referencia/${a.id}`} />}
                        nativeButton={false}
                        className="rounded-full text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-500 dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <DownloadIcon className="size-3.5" />
                      </Button>
                      <MenuArchivo
                        archivo={a}
                        href={href}
                        admin={admin}
                        onEditar={onEditar}
                        onRetirado={onRetirado}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
