"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ExtractoMarcado } from "@/components/documentos/extracto-marcado";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { esHojaDeCalculo } from "@/lib/hojas-calculo";
import { hrefDocumentoBiblioteca, type FiltroBiblioteca } from "../schemas";
import type { ArchivoBiblioteca } from "../server/biblioteca";
import type { CoincidenciaBiblioteca } from "../server/buscar-en-textos";
import { EstadoArchivoBadge, MenuArchivo, estadoTarjeta } from "./tarjeta-archivo-drive";

/**
 * Los archivos que coinciden con la búsqueda, separados por el motivo: la
 * ficha, su contenido o un tema relacionado. Cada uno muestra el pedazo del
 * texto y abre en esa página.
 */
export function ResultadosBusqueda({
  archivos,
  coincideFicha,
  busqueda: { coincidencias, buscando, error },
  filtro,
  admin,
  vacio,
  onEditar,
  onRetirado,
}: {
  /** Los de la carpeta y los filtros elegidos, coincidan o no. */
  archivos: ArchivoBiblioteca[];
  coincideFicha: (archivo: ArchivoBiblioteca) => boolean;
  busqueda: { coincidencias: CoincidenciaBiblioteca[]; buscando: boolean; error: boolean };
  filtro: FiltroBiblioteca;
  admin: boolean;
  /** Lo que se muestra si no hay ningún resultado. */
  vacio: ReactNode;
  onEditar: (archivo: ArchivoBiblioteca) => void;
  onRetirado: () => void;
}) {
  const porId = new Map(archivos.map((a) => [a.id, a]));
  const deFicha = archivos.filter(coincideFicha);
  const enFicha = new Set(deFicha.map((a) => a.id));
  const textos = new Map(coincidencias.map((c) => [c.id, c]));
  // Las hojas de cálculo van después: suelen coincidir por una celda suelta.
  const deTexto = (relacionado: boolean) =>
    coincidencias
      .flatMap((c) => {
        const a = c.relacionado === relacionado && !enFicha.has(c.id) ? porId.get(c.id) : undefined;
        return a ? [a] : [];
      })
      .sort((a, b) => Number(esHojaDeCalculo(a.archivo)) - Number(esHojaDeCalculo(b.archivo)));
  const grupos = [
    { titulo: "Coinciden por el nombre o la descripción", archivos: deFicha },
    { titulo: "Lo mencionan en su contenido", archivos: deTexto(false) },
    { titulo: "Tratan un tema relacionado", archivos: deTexto(true) },
  ].filter((g) => g.archivos.length > 0);

  return (
    <div className="space-y-6">
      <p role="status" className="text-xs text-slate-500 empty:hidden dark:text-slate-400">
        {buscando ? "Buscando dentro de los documentos..." : null}
      </p>
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          No se pudo buscar dentro de los documentos. Solo se buscó por nombre y descripción.
        </p>
      )}
      {grupos.map((g) => (
        <section key={g.titulo} aria-label={g.titulo} className="space-y-2">
          <h2 className="flex items-baseline gap-x-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            {g.titulo}
            <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-slate-400">{g.archivos.length}</span>
          </h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:divide-white/6 dark:border-white/10 dark:bg-[#121824]">
            {g.archivos.map((a) => {
              const texto = textos.get(a.id);
              const href = hrefDocumentoBiblioteca(a.id, filtro, texto?.pagina);
              return (
                <li key={a.id} className="flex items-center gap-2 pr-3 transition-colors hover:bg-[#f3f6fc] dark:hover:bg-white/5">
                  <Link href={href} className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset">
                    <IconoDocumento nombre={a.archivo} className="mt-0.5 size-5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-medium text-slate-900 dark:text-slate-100">{a.titulo}</span>
                      <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {texto ? <ExtractoMarcado trozos={texto.extracto} /> : a.descripcion}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-x-4 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{a.categoriaNombre}</span>
                        {texto?.pagina && <span>Página {texto.pagina}</span>}
                      </span>
                    </span>
                  </Link>
                  <EstadoArchivoBadge estado={estadoTarjeta(a)} compacto />
                  <MenuArchivo archivo={a} href={href} admin={admin} onEditar={onEditar} onRetirado={onRetirado} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!grupos.length && !buscando && vacio}
    </div>
  );
}
