"use client";

import { DownloadIcon, SearchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconoDocumento } from "@/features/proyectos/components/icono-documento";
import { ORIGENES, type OrigenBiblioteca } from "../categorias";
import { hrefDocumentoBiblioteca, type FiltroBiblioteca } from "../schemas";
import type { ArchivoBiblioteca, GrupoBiblioteca } from "../server/biblioteca";

const EXTENSION_DE_FORMATO: Record<string, string> = {
  PDF: ".pdf",
  Word: ".docx",
  Excel: ".xlsx",
};

const ORDEN_ORIGENES = Object.keys(ORIGENES) as OrigenBiblioteca[];

function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function coincideBusqueda(a: ArchivoBiblioteca, termino: string) {
  if (!termino) return true;
  const pajar = normalizar([a.titulo, a.descripcion, a.archivo, ...a.entregables, ...a.aplicaA].join(" "));
  return pajar.includes(termino);
}

/**
 * Cuadrícula con los archivos de la biblioteca: primero lo externo (ART,
 * ministerios) y luego lo propio de Aliados Oxi, cada parte agrupada por uso.
 * Al elegir un archivo se abre su página de detalle con aplicabilidad y visor.
 */
export function ListaBiblioteca({
  grupos,
  total,
  filtro,
  titulo,
}: {
  grupos: GrupoBiblioteca[];
  total: number;
  filtro: FiltroBiblioteca;
  titulo: string;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [formato, setFormato] = useState<string>("todos");

  const formatosDisponibles = useMemo(() => {
    const conteos = new Map<string, number>();
    for (const g of grupos) {
      for (const a of g.archivos) {
        conteos.set(a.formato, (conteos.get(a.formato) ?? 0) + 1);
      }
    }
    return ["PDF", "Word", "Excel"]
      .filter((f) => (conteos.get(f) ?? 0) > 0)
      .map((f) => ({ nombre: f, extension: EXTENSION_DE_FORMATO[f] }));
  }, [grupos]);

  const termino = normalizar(busqueda.trim());

  const gruposFiltrados = useMemo(
    () =>
      grupos
        .map((g) => ({
          ...g,
          archivos: g.archivos.filter((a) => (formato === "todos" || a.formato === formato) && coincideBusqueda(a, termino)),
        }))
        .filter((g) => g.archivos.length > 0),
    [grupos, formato, termino],
  );

  const visibles = gruposFiltrados.reduce((acc, g) => acc + g.archivos.length, 0);
  const hayFiltroLocal = Boolean(termino || formato !== "todos");

  return (
    <div className="space-y-6">
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{titulo}</span>
            <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
              {hayFiltroLocal ? `${visibles} de ${total}` : `${total} ${total === 1 ? "archivo" : "archivos"}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <SearchIcon size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar archivo o tema"
                aria-label="Buscar en la biblioteca"
                className="h-8 rounded-lg bg-white pr-8 pl-8 text-xs shadow-xs dark:bg-[#121824]"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <XIcon size={13} />
                </button>
              )}
            </div>

            {formatosDisponibles.length > 1 && (
              <div className="flex items-center gap-1" role="group" aria-label="Filtrar por formato">
                <ChipFormato activo={formato === "todos"} onClick={() => setFormato("todos")}>
                  Todos
                </ChipFormato>
                {formatosDisponibles.map((f) => (
                  <ChipFormato key={f.nombre} activo={formato === f.nombre} onClick={() => setFormato(formato === f.nombre ? "todos" : f.nombre)}>
                    <IconoDocumento nombre={f.extension} className="size-3.5" />
                    <span>{f.nombre}</span>
                  </ChipFormato>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {grupos.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-[#121824] dark:text-slate-400">
          Ningún archivo aplica a este filtro.
        </div>
      ) : gruposFiltrados.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[#121824]">
          <p className="text-sm text-slate-500 dark:text-slate-400">No hay archivos que coincidan con tu búsqueda.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setBusqueda("");
              setFormato("todos");
            }}
          >
            Restablecer búsqueda
          </Button>
        </div>
      ) : (
        <div className="space-y-10">
          {ORDEN_ORIGENES.map((origen) => {
            const delOrigen = gruposFiltrados.filter((g) => g.origen === origen);
            if (delOrigen.length === 0) return null;
            return (
              <section key={origen} aria-labelledby={`origen-${origen}`} className="space-y-6">
                <div>
                  <h2 id={`origen-${origen}`} className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {ORIGENES[origen].nombre}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{ORIGENES[origen].descripcion}</p>
                </div>
                {delOrigen.map((g) => (
                  <section key={g.categoria} className="space-y-3">
                    <div className="flex items-baseline justify-between gap-4 border-b border-slate-200/80 pb-2 dark:border-white/10">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{g.nombre}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{g.descripcion}</p>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-slate-400 dark:text-slate-500">
                        {g.archivos.length} {g.archivos.length === 1 ? "archivo" : "archivos"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                      {g.archivos.map((a) => (
                        <TarjetaArchivo key={a.id} archivo={a} href={hrefDocumentoBiblioteca(a.id, filtro)} />
                      ))}
                    </div>
                  </section>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ChipFormato({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
        activo
          ? "bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900"
          : "bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100 hover:text-slate-900 dark:bg-[#121824] dark:text-slate-300 dark:ring-white/10 dark:hover:bg-white/10 dark:hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function TarjetaArchivo({ archivo: a, href }: { archivo: ArchivoBiblioteca; href: string }) {
  return (
    <article className="group relative flex flex-col rounded-2xl border border-slate-200/80 bg-white shadow-xs transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-white/10 dark:bg-[#121824] dark:hover:border-white/20">
      <Link href={href} title={a.titulo} className="flex min-h-36 flex-1 flex-col justify-between p-4">
        <div className="flex items-start gap-x-2 pr-6">
          <IconoDocumento nombre={a.archivo} className="size-8" />
          {a.subido && a.subido.estado !== "texto" && (
            <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20">
              {a.subido.estado === null ? "Leyendo" : "Hugo no lo lee"}
            </span>
          )}
        </div>
        <p className="mt-4 line-clamp-3 text-[13px] font-medium leading-snug text-slate-900 dark:text-slate-100">{a.titulo}</p>
      </Link>

      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Descargar el original de ${a.titulo}`}
        title={`Descargar original ${a.extension}`}
        render={<a href={`/api/referencia/${a.id}`} />}
        nativeButton={false}
        className="absolute top-2.5 right-2.5 text-slate-400 opacity-100 transition-opacity hover:bg-slate-100 hover:text-slate-800 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 dark:text-slate-500 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <DownloadIcon className="size-3.5" />
      </Button>
    </article>
  );
}
