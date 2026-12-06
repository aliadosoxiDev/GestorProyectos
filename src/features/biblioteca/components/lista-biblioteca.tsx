"use client";

import { DownloadIcon, SearchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import { OrbeOxia } from "@/components/orbe-oxia";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RubberSegment } from "@/components/ui/rubber-segment";
import { ThoughtLine } from "@/components/ui/thought-line";
import { IconoDocumento } from "@/features/proyectos/components/icono-documento";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { ORIGENES, type OrigenBiblioteca } from "../categorias";
import {
  FORMATOS_FILTRO,
  hrefBiblioteca,
  hrefDocumentoBiblioteca,
  type FiltroBiblioteca,
  type FiltroServidor,
  type FormatoFiltro,
} from "../schemas";
import type { ArchivoBiblioteca, GrupoBiblioteca } from "../server/biblioteca";
import { MODALIDAD_CORTA, SelectorBiblioteca } from "./selector-biblioteca";

const TODAS = "todas";

const EXTENSION_DE_FORMATO: Record<string, string> = {
  PDF: ".pdf",
  Word: ".docx",
  Excel: ".xlsx",
};

const ORDEN_ORIGENES = Object.keys(ORIGENES) as OrigenBiblioteca[];

type TabOrigen = "todos" | OrigenBiblioteca;

const TABS_ORIGEN = [
  { value: "todos", label: "Todos" },
  { value: "externa", label: "Normativa y externos" },
  { value: "propia", label: "Aliados Oxi" },
] satisfies { value: TabOrigen; label: string }[];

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
 * Vista principal de la biblioteca: una sola barra superior con pestañas por
 * origen, buscador y popover de filtros, seguida de tarjetas horizontales
 * legibles que muestran título completo, descripción breve y aplicabilidad.
 */
export function ListaBiblioteca({
  grupos,
  filtro: filtroInicial,
}: {
  grupos: GrupoBiblioteca[];
  filtro: FiltroBiblioteca;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Modalidad, opción y fase las filtra el servidor. Mientras llega la página
  // nueva, los controles reflejan de inmediato lo elegido.
  const [servidor, setServidor] = useOptimistic<FiltroServidor>({
    modalidad: filtroInicial.modalidad,
    opcion: filtroInicial.opcion,
    fase: filtroInicial.fase,
  });
  // Origen, formato y búsqueda los filtra la lista: cambian la URL sin volver al servidor.
  const [origen, setOrigen] = useState<TabOrigen>(filtroInicial.origen ?? "todos");
  const [formato, setFormato] = useState<string>(filtroInicial.formato ?? "todos");
  const [busqueda, setBusqueda] = useState(filtroInicial.q ?? "");

  const vistaDe = (v: { origen: TabOrigen; formato: string; busqueda: string }): FiltroBiblioteca => ({
    origen: v.origen === "todos" ? undefined : v.origen,
    formato: FORMATOS_FILTRO.includes(v.formato as FormatoFiltro) ? (v.formato as FormatoFiltro) : undefined,
    q: v.busqueda.trim() || undefined,
  });
  const filtro: FiltroBiblioteca = { ...servidor, ...vistaDe({ origen, formato, busqueda }) };

  /** Cambia la vista y la deja en la URL (sin pasar por el servidor) para que volver del detalle la conserve. */
  const cambiarVista = (cambio: Partial<{ origen: TabOrigen; formato: string; busqueda: string }>) => {
    const nueva = { origen, formato, busqueda, ...cambio };
    if (cambio.origen !== undefined) setOrigen(cambio.origen);
    if (cambio.formato !== undefined) setFormato(cambio.formato);
    if (cambio.busqueda !== undefined) setBusqueda(cambio.busqueda);
    window.history.replaceState(null, "", hrefBiblioteca({ ...servidor, ...vistaDe(nueva) }));
  };

  const cambiarFiltro = (cambio: Partial<Record<keyof FiltroServidor, string>>) =>
    startTransition(() => {
      const nuevo = { ...servidor };
      for (const [clave, valor] of Object.entries(cambio)) {
        Object.assign(nuevo, { [clave]: valor === TODAS ? undefined : valor });
      }
      setServidor(nuevo);
      router.push(hrefBiblioteca({ ...filtro, ...nuevo }), { scroll: false });
    });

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
        .filter((g) => origen === "todos" || g.origen === origen)
        .map((g) => ({
          ...g,
          archivos: g.archivos.filter((a) => (formato === "todos" || a.formato === formato) && coincideBusqueda(a, termino)),
        }))
        .filter((g) => g.archivos.length > 0),
    [grupos, origen, formato, termino],
  );

  const visibles = gruposFiltrados.reduce((acc, g) => acc + g.archivos.length, 0);

  const chipsActivos: { clave: string; etiqueta: string; alQuitar: () => void }[] = [];
  if (filtro.modalidad) {
    const nombre = MODALIDADES_PROYECTO[filtro.modalidad].nombre;
    chipsActivos.push({
      clave: "modalidad",
      etiqueta: MODALIDAD_CORTA[nombre] ?? nombre,
      alQuitar: () => cambiarFiltro({ modalidad: TODAS }),
    });
  }
  if (filtro.opcion) {
    chipsActivos.push({
      clave: "opcion",
      etiqueta: OPCIONES_VINCULACION[filtro.opcion].nombre,
      alQuitar: () => cambiarFiltro({ opcion: TODAS }),
    });
  }
  if (filtro.fase) {
    chipsActivos.push({
      clave: "fase",
      etiqueta: FASES_PROYECTO[filtro.fase].nombre,
      alQuitar: () => cambiarFiltro({ fase: TODAS }),
    });
  }
  if (formato !== "todos") {
    chipsActivos.push({
      clave: "formato",
      etiqueta: formato,
      alQuitar: () => cambiarVista({ formato: "todos" }),
    });
  }

  const hayFiltroCualquiera = chipsActivos.length > 0 || Boolean(termino);

  const hayFiltroServidor = Boolean(servidor.modalidad || servidor.opcion || servidor.fase);

  const limpiarFiltros = () => {
    cambiarVista({ formato: "todos" });
    if (hayFiltroServidor) cambiarFiltro({ modalidad: TODAS, opcion: TODAS, fase: TODAS });
  };

  const restablecerTodo = () => {
    cambiarVista({ origen: "todos", formato: "todos", busqueda: "" });
    if (hayFiltroServidor) cambiarFiltro({ modalidad: TODAS, opcion: TODAS, fase: TODAS });
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RubberSegment
            aria-label="Origen de los documentos"
            items={TABS_ORIGEN}
            value={origen}
            onChange={(nuevo) => cambiarVista({ origen: nuevo })}
            size="md"
          />

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-initial lg:w-72">
              <SearchIcon size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                value={busqueda}
                onChange={(e) => cambiarVista({ busqueda: e.target.value })}
                placeholder="Buscar archivo o tema"
                aria-label="Buscar en la biblioteca"
                className="h-9 rounded-lg bg-white pr-8 pl-9 text-sm shadow-2xs dark:bg-[#121824]"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => cambiarVista({ busqueda: "" })}
                  aria-label="Limpiar búsqueda"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <XIcon size={14} />
                </button>
              )}
            </div>

            <SelectorBiblioteca
              filtro={filtro}
              onCambiarFiltro={cambiarFiltro}
              formato={formato}
              formatosDisponibles={formatosDisponibles}
              onCambiarFormato={(nuevo) => cambiarVista({ formato: nuevo })}
              onLimpiarTodo={limpiarFiltros}
            />
          </div>
        </div>

        {hayFiltroCualquiera && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100/70 px-3 py-2 dark:bg-white/5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                {visibles} {visibles === 1 ? "archivo" : "archivos"}
              </span>
              {chipsActivos.map((chip) => (
                <button
                  key={chip.clave}
                  type="button"
                  onClick={chip.alQuitar}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:bg-[#121824] dark:text-slate-200 dark:ring-white/10 dark:hover:bg-white/10"
                >
                  <span>{chip.etiqueta}</span>
                  <XIcon className="size-3 text-slate-400" />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={restablecerTodo}
              className="cursor-pointer text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Limpiar todo
            </button>
          </div>
        )}
      </div>

      {grupos.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[#121824]">
          <p className="text-sm text-slate-500 dark:text-slate-400">Ningún archivo aplica a este filtro.</p>
          <Button type="button" variant="outline" size="sm" onClick={restablecerTodo}>
            Ver todos los archivos
          </Button>
        </div>
      ) : gruposFiltrados.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[#121824]">
          <p className="text-sm text-slate-500 dark:text-slate-400">No hay archivos que coincidan con tu búsqueda en esta vista.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {origen !== "todos" && (
              <Button type="button" variant="outline" size="sm" onClick={() => cambiarVista({ origen: "todos" })}>
                Ver en toda la biblioteca
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={restablecerTodo}>
              Restablecer filtros
            </Button>
          </div>
        </div>
      ) : origen === "todos" ? (
        <div className="space-y-10">
          {ORDEN_ORIGENES.map((claveOrigen) => {
            const delOrigen = gruposFiltrados.filter((g) => g.origen === claveOrigen);
            if (delOrigen.length === 0) return null;
            return (
              <section key={claveOrigen} aria-labelledby={`origen-${claveOrigen}`} className="space-y-5">
                <h2
                  id={`origen-${claveOrigen}`}
                  className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400"
                >
                  {ORIGENES[claveOrigen].nombre}
                </h2>
                <div className="space-y-7">
                  {delOrigen.map((g) => (
                    <SeccionCategoria key={g.categoria} grupo={g} filtro={filtro} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-7">
          {gruposFiltrados.map((g) => (
            <SeccionCategoria key={g.categoria} grupo={g} filtro={filtro} />
          ))}
        </div>
      )}
    </div>
  );
}

function SeccionCategoria({ grupo, filtro }: { grupo: GrupoBiblioteca; filtro: FiltroBiblioteca }) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-4 border-b border-slate-200/80 pb-2 dark:border-white/10">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100" title={grupo.descripcion}>
          {grupo.nombre}
        </h3>
        <span className="shrink-0 text-xs tabular-nums text-slate-400 dark:text-slate-500">
          {grupo.archivos.length} {grupo.archivos.length === 1 ? "archivo" : "archivos"}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {grupo.archivos.map((a) => (
          <TarjetaArchivo key={a.id} archivo={a} href={hrefDocumentoBiblioteca(a.id, filtro)} />
        ))}
      </div>
    </section>
  );
}

/** Estado especial de un archivo subido mientras Hugo lo ubica o cuando requiere revisión. */
function estadoTarjeta(a: ArchivoBiblioteca): "ubicando" | "no_lee" | "revisar" | null {
  if (!a.subido) return null;
  if (a.subido.estado === null) return "ubicando";
  if (a.subido.estado !== "texto") return "no_lee";
  return a.subido.ubicacionPendiente ? "revisar" : null;
}

function TarjetaArchivo({ archivo: a, href }: { archivo: ArchivoBiblioteca; href: string }) {
  const etiquetas = a.aplicaA.map((item) => MODALIDAD_CORTA[item] ?? item);
  const estado = estadoTarjeta(a);

  return (
    <article
      className={`group flex items-center justify-between gap-2 rounded-xl border bg-white transition-all hover:shadow-sm dark:bg-[#121824] ${
        estado === "ubicando"
          ? "border-blue-200/80 ring-1 ring-blue-500/10 hover:border-blue-300 dark:border-blue-400/25 dark:ring-blue-400/10 dark:hover:border-blue-400/40"
          : "border-slate-200/80 hover:border-slate-300 dark:border-white/10 dark:hover:border-white/20"
      }`}
    >
      <Link href={href} className="flex min-w-0 flex-1 items-start gap-3.5 py-3.5 pl-4">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 ring-1 ring-slate-200/70 dark:bg-white/5 dark:ring-white/10">
          <IconoDocumento nombre={a.archivo} className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13.5px] font-medium leading-snug text-slate-900 dark:text-slate-100">{a.titulo}</p>
            {estado === "ubicando" && (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-2 py-0.5 shadow-2xs dark:border-white/15 dark:bg-[#1e2027]">
                <OrbeOxia animado={false} className="size-3.5" />
                <ThoughtLine
                  label="Hugo lo está ubicando…"
                  working
                  glyph="none"
                  showTimer={false}
                  collapsible={false}
                  fontSize={11}
                  className="text-slate-700 dark:text-slate-200"
                />
              </span>
            )}
            {estado === "no_lee" && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20">
                <OrbeOxia animado={false} className="size-3.5" />
                <span>Hugo no lo lee</span>
              </span>
            )}
            {estado === "revisar" && (
              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20">
                Ubicación por revisar
              </span>
            )}
          </div>

          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">{a.descripcion}</p>

          {etiquetas.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {etiquetas.map((etiqueta) => (
                <span
                  key={etiqueta}
                  className="rounded-md bg-slate-100/90 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-white/8 dark:text-slate-300"
                >
                  {etiqueta}
                </span>
              ))}
            </div>
          )}
        </div>
      </Link>

      <div className="shrink-0 pr-3">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Descargar el original de ${a.titulo}`}
          title={`Descargar original ${a.extension}`}
          render={<a href={`/api/referencia/${a.id}`} />}
          nativeButton={false}
          className="text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 group-hover:text-slate-600 dark:text-slate-500 dark:hover:bg-white/10 dark:hover:text-white dark:group-hover:text-slate-300"
        >
          <DownloadIcon className="size-4" />
        </Button>
      </div>
    </article>
  );
}
