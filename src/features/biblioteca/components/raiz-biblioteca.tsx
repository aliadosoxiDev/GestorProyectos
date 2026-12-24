"use client";

import Link from "next/link";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { formatoFechaCorta } from "@/lib/formato";
import { ORIGENES, type OrigenBiblioteca } from "../domain/categorias";
import { archivosRecientes } from "../domain/recientes";
import { hrefDocumentoBiblioteca, type FiltroBiblioteca } from "../schemas";
import type { ArchivoBiblioteca } from "../server/biblioteca";
import { EstadoArchivoBadge, TarjetaCarpetaDrive, estadoTarjeta, type CarpetaDrive } from "./tarjeta-archivo-drive";

const RECIENTES = 6;
const ORDEN_ORIGENES = Object.keys(ORIGENES) as OrigenBiblioteca[];

/**
 * La entrada de la biblioteca: las carpetas con lo que guarda cada una (las
 * vacías al final) y lo último que llegó. La lista completa se abre aparte
 * para no repetir aquí lo que ya está en las carpetas.
 */
export function RaizBiblioteca({
  carpetas,
  archivos,
  filtro,
  onVerTodos,
}: {
  carpetas: CarpetaDrive[];
  archivos: ArchivoBiblioteca[];
  filtro: FiltroBiblioteca;
  onVerTodos: () => void;
}) {
  return (
    <div className="space-y-8">
      {ORDEN_ORIGENES.map((origen) => (
        <section key={origen} aria-labelledby={`carpetas-${origen}`} className="space-y-3">
          <h2 id={`carpetas-${origen}`} className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {ORIGENES[origen].nombre}
          </h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {carpetas
              .filter((c) => c.origen === origen)
              .sort((a, b) => Number(a.cantidad === 0) - Number(b.cantidad === 0))
              .map((c) => (
                <TarjetaCarpetaDrive key={c.clave} carpeta={c} conDescripcion />
              ))}
          </div>
        </section>
      ))}

      {archivos.length > 0 && (
        <section aria-labelledby="archivos-recientes" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h2 id="archivos-recientes" className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Agregados o actualizados hace poco
            </h2>
            <button
              type="button"
              onClick={onVerTodos}
              className="cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-azul-marca transition-colors hover:bg-slate-200/60 dark:text-azul-claro-marca dark:hover:bg-white/10"
            >
              Ver todos los archivos ({archivos.length})
            </button>
          </div>
          <ul className="grid gap-x-6 gap-y-1 md:grid-cols-2">
            {archivosRecientes(archivos, RECIENTES).map((a) => (
              <li key={a.id} className="min-w-0">
                <Link
                  href={hrefDocumentoBiblioteca(a.id, filtro)}
                  title={a.descripcion}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-slate-200/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:hover:bg-white/5"
                >
                  <IconoDocumento nombre={a.archivo} className="size-5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-slate-800 dark:text-slate-100">{a.titulo}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{a.categoriaNombre}</span>
                  </span>
                  <EstadoArchivoBadge estado={estadoTarjeta(a)} compacto />
                  {a.fecha && (
                    <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatoFechaCorta(a.fecha)}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
