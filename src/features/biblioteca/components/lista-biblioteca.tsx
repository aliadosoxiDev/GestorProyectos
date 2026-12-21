"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronRightIcon,
  FolderOpenIcon,
  LayoutGridIcon,
  ListIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CATEGORIAS,
  ORIGENES,
  esCategoriaDeProyecto,
  type CategoriaBiblioteca,
  type OrigenBiblioteca,
} from "../domain/categorias";
import {
  FORMATOS_FILTRO,
  hrefBiblioteca,
  hrefDocumentoBiblioteca,
  type FiltroBiblioteca,
  type FiltroServidor,
  type FormatoFiltro,
  type OrdenBiblioteca,
  type VistaBiblioteca,
} from "../schemas";
import type { ArchivoBiblioteca, GrupoBiblioteca } from "../server/biblioteca";
import type { FuenteHugo } from "../server/fuentes-hugo";
import { FuentesHugo } from "./fuentes-hugo";
import { FormularioDocumento } from "./formulario-documento";
import { NuevaCarpetaProyecto } from "./nueva-carpeta-proyecto";
import { ORIGEN_CORTO, SelectorBiblioteca } from "./selector-biblioteca";
import { TarjetaArchivoDrive, TarjetaCarpetaDrive, type CarpetaDrive } from "./tarjeta-archivo-drive";
import { VistaListaDrive } from "./vista-lista-drive";

const TODAS = "todas";

const EXTENSION_DE_FORMATO: Record<string, string> = {
  PDF: ".pdf",
  Word: ".docx",
  Excel: ".xlsx",
};

const ORDEN_ORIGENES = Object.keys(ORIGENES) as OrigenBiblioteca[];

type TabOrigen = "todos" | OrigenBiblioteca;

type EstadoVista = {
  origen: TabOrigen;
  categoria?: CategoriaBiblioteca;
  /** Subcarpeta abierta dentro de una categoría de proyectos. */
  proyecto?: string;
  formato: string;
  vista: VistaBiblioteca;
  orden: OrdenBiblioteca;
  busqueda: string;
};

function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function coincideBusqueda(a: ArchivoBiblioteca, termino: string) {
  if (!termino) return true;
  const pajar = normalizar(
    [a.titulo, a.descripcion, a.archivo, a.categoriaNombre, ...a.entregables, ...a.aplicaA].join(" "),
  );
  return pajar.includes(termino);
}

const comparar = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" });

/**
 * Vista principal de la biblioteca al estilo de Google Drive: ruta navegable
 * por origen, categoría y, en las categorías de proyectos, proyecto. Buscador, chips de filtro, conmutador entre
 * cuadrícula y lista, carpetas compactas arriba y tarjetas de archivo abajo.
 */
export function ListaBiblioteca({
  fuentes,
  grupos,
  filtro: filtroInicial,
  admin = false,
}: {
  grupos: GrupoBiblioteca[];
  fuentes: FuenteHugo[];
  filtro: FiltroBiblioteca;
  admin?: boolean;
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

  // Origen, carpeta, formato, vista, orden y búsqueda los filtra el navegador:
  // cambian la URL con `replaceState` para que volver del detalle conserve la vista.
  const [origen, setOrigen] = useState<TabOrigen>(
    filtroInicial.categoria ? "todos" : (filtroInicial.origen ?? "todos"),
  );
  const [categoria, setCategoria] = useState<CategoriaBiblioteca | undefined>(filtroInicial.categoria);
  const [proyecto, setProyecto] = useState<string | undefined>(
    filtroInicial.categoria && esCategoriaDeProyecto(filtroInicial.categoria) ? filtroInicial.proyecto : undefined,
  );
  const [formato, setFormato] = useState<string>(filtroInicial.formato ?? "todos");
  const [vista, setVista] = useState<VistaBiblioteca>(filtroInicial.vista ?? "cuadricula");
  const [orden, setOrden] = useState<OrdenBiblioteca>(filtroInicial.orden ?? "asc");
  const [busqueda, setBusqueda] = useState(filtroInicial.q ?? "");

  const [editando, setEditando] = useState<ArchivoBiblioteca | null>(null);
  const [vezEdicion, setVezEdicion] = useState(0);

  const vistaDe = (v: EstadoVista): FiltroBiblioteca => ({
    origen: v.categoria ? undefined : v.origen === "todos" ? undefined : v.origen,
    categoria: v.categoria,
    proyecto: v.categoria ? v.proyecto : undefined,
    formato: FORMATOS_FILTRO.includes(v.formato as FormatoFiltro) ? (v.formato as FormatoFiltro) : undefined,
    vista: v.vista === "cuadricula" ? undefined : v.vista,
    orden: v.orden === "asc" ? undefined : v.orden,
    q: v.busqueda.trim() || undefined,
  });

  const filtro: FiltroBiblioteca = {
    ...servidor,
    ...vistaDe({ origen, categoria, proyecto, formato, vista, orden, busqueda }),
  };

  /** Cambia la vista y la deja en la URL sin volver al servidor. */
  const cambiarVista = (cambio: Partial<EstadoVista>) => {
    const nueva: EstadoVista = { origen, categoria, proyecto, formato, vista, orden, busqueda, ...cambio };
    // Cambiar de carpeta cierra el proyecto abierto, salvo que se abra uno.
    if ("categoria" in cambio && !("proyecto" in cambio)) nueva.proyecto = undefined;
    if ("origen" in cambio) setOrigen(nueva.origen);
    if ("categoria" in cambio) setCategoria(nueva.categoria);
    if ("categoria" in cambio || "proyecto" in cambio) setProyecto(nueva.proyecto);
    if ("formato" in cambio) setFormato(nueva.formato);
    if ("vista" in cambio) setVista(nueva.vista);
    if ("orden" in cambio) setOrden(nueva.orden);
    if ("busqueda" in cambio) setBusqueda(nueva.busqueda);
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
  const origenActivo: TabOrigen = categoria ? CATEGORIAS[categoria].origen : origen;

  const gruposFiltrados = useMemo(
    () =>
      grupos
        .filter((g) => origenActivo === "todos" || g.origen === origenActivo)
        .map((g) => ({
          ...g,
          archivos: g.archivos.filter(
            (a) => (formato === "todos" || a.formato === formato) && coincideBusqueda(a, termino),
          ),
        })),
    [grupos, origenActivo, formato, termino],
  );

  const hayFiltroEnArchivos = Boolean(
    termino || formato !== "todos" || servidor.modalidad || servidor.opcion || servidor.fase,
  );

  const archivosDeCarpeta = useMemo(
    () =>
      categoria
        ? (gruposFiltrados.find((g) => g.categoria === categoria)?.archivos ?? [])
        : gruposFiltrados.flatMap((g) => g.archivos),
    [categoria, gruposFiltrados],
  );

  // En una categoría de proyectos, cada proyecto es una subcarpeta. Al buscar
  // o filtrar se ven los archivos de todos los proyectos, como en Drive.
  const conSubcarpetas = Boolean(categoria && esCategoriaDeProyecto(categoria) && !proyecto && !hayFiltroEnArchivos);

  const carpetasACategoria = useMemo(
    () => (categoria ? (grupos.find((g) => g.categoria === categoria)?.carpetas ?? []) : []),
    [grupos, categoria],
  );

  const carpetasVisibles = useMemo((): CarpetaDrive[] => {
    if (conSubcarpetas && categoria) {
      // Las creadas a mano se ven aunque estén vacías.
      const conteos = new Map<string, number>(carpetasACategoria.map((nombre) => [nombre, 0]));
      for (const a of archivosDeCarpeta) {
        if (a.proyecto) conteos.set(a.proyecto, (conteos.get(a.proyecto) ?? 0) + 1);
      }
      return [...conteos]
        .sort(([a], [b]) => comparar(a, b))
        .map(([nombre, cantidad]) => ({
          clave: `proyecto-${nombre}`,
          nombre,
          descripcion: `Archivos del proyecto ${nombre}`,
          origen: CATEGORIAS[categoria].origen,
          cantidad,
          abrir: () => cambiarVista({ proyecto: nombre }),
        }));
    }
    if (categoria || hayFiltroEnArchivos) return [];
    return gruposFiltrados.map((g) => ({
      clave: g.categoria,
      nombre: g.nombre,
      descripcion: g.descripcion,
      origen: g.origen,
      cantidad: g.archivos.length,
      abrir: () => cambiarVista({ categoria: g.categoria, origen: "todos" }),
    }));
    // cambiarVista cambia en cada render: las carpetas dependen solo de lo que se ve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conSubcarpetas, categoria, carpetasACategoria, archivosDeCarpeta, hayFiltroEnArchivos, gruposFiltrados]);

  const archivosVisibles = useMemo(() => {
    const base = proyecto
      ? archivosDeCarpeta.filter((a) => a.proyecto === proyecto)
      : conSubcarpetas
        ? archivosDeCarpeta.filter((a) => !a.proyecto)
        : archivosDeCarpeta;

    return [...base].sort((a, b) => {
      const aPendiente = a.subido?.estado === null ? 0 : 1;
      const bPendiente = b.subido?.estado === null ? 0 : 1;
      if (aPendiente !== bPendiente) return aPendiente - bPendiente;
      const comparacion = comparar(a.titulo, b.titulo);
      return orden === "asc" ? comparacion : -comparacion;
    });
  }, [proyecto, conSubcarpetas, archivosDeCarpeta, orden]);

  /** Los proyectos que ya tienen subcarpeta, para sugerirlos al editar un archivo. */
  const proyectosConocidos = useMemo(
    () =>
      [
        ...new Set(grupos.flatMap((g) => [...g.carpetas, ...g.archivos.flatMap((a) => (a.proyecto ? [a.proyecto] : []))])),
      ].sort(comparar),
    [grupos],
  );

  const hayFiltroServidor = Boolean(servidor.modalidad || servidor.opcion || servidor.fase);
  const fuentesVisibles = fuentes.filter((f) => {
    if (formato !== "todos" || hayFiltroServidor) return false;
    const precios = ["honorarios", "apu", "dotacion", "indices"].includes(f.id);
    if (categoria && !(categoria === "precios" && precios)) return false;
    if (origenActivo !== "todos" && origenActivo !== (f.id === "reglas" ? "propia" : "externa")) return false;
    const texto = normalizar([
      f.nombre, f.estado, f.detalle, precios ? CATEGORIAS.precios.nombre : "",
      ...f.enlaces.map((e) => e.nombre), ...(f.departamentos ?? []),
    ].join(" "));
    return termino.split(/\s+/).every((palabra) => texto.includes(palabra));
  });
  const soloFuentes = fuentesVisibles.length > 0 && !archivosVisibles.length && !carpetasVisibles.length;
  const sinArchivosEnFiltro = hayFiltroServidor && grupos.every((g) => g.archivos.length === 0);
  const enCarpetaVacia =
    Boolean(categoria) && !hayFiltroEnArchivos && archivosVisibles.length === 0 && carpetasVisibles.length === 0;

  const limpiarFiltros = () => {
    cambiarVista({ origen: categoria ? origen : "todos", formato: "todos" });
    if (hayFiltroServidor) cambiarFiltro({ modalidad: TODAS, opcion: TODAS, fase: TODAS });
  };

  const restablecerTodo = () => {
    cambiarVista({ origen: "todos", categoria: undefined, formato: "todos", busqueda: "" });
    if (hayFiltroServidor) cambiarFiltro({ modalidad: TODAS, opcion: TODAS, fase: TODAS });
  };

  const abrirCarpeta = (cat: CategoriaBiblioteca) => {
    cambiarVista({ categoria: cat, origen: "todos" });
  };

  const abrirEdicion = (archivo: ArchivoBiblioteca) => {
    setEditando(archivo);
    setVezEdicion((v) => v + 1);
  };

  const alternarOrden = () => {
    cambiarVista({ orden: orden === "asc" ? "desc" : "asc" });
  };

  const infoCarpetaActual = categoria ? CATEGORIAS[categoria] : null;
  const mostrarCarpetaEnArchivo = !categoria;

  return (
    <div className="space-y-4">
      {/* Barra superior estilo Drive: ruta navegable, buscador y conmutador de vista */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Ruta en la biblioteca" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          <button
            type="button"
            onClick={() => cambiarVista({ origen: "todos", categoria: undefined })}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 font-medium transition-colors ${
              !categoria && origen === "todos"
                ? "text-slate-900 dark:text-white"
                : "text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            }`}
          >
            <FolderOpenIcon className="size-4 shrink-0 text-slate-400 dark:text-slate-500" />
            <span>Mi biblioteca</span>
          </button>

          {(origen !== "todos" || categoria) && (
            <>
              <ChevronRightIcon className="size-4 shrink-0 text-slate-400" />
              <button
                type="button"
                onClick={() =>
                  cambiarVista({
                    origen: categoria ? CATEGORIAS[categoria].origen : origen,
                    categoria: undefined,
                  })
                }
                className={`cursor-pointer truncate rounded-lg px-2 py-1 font-medium transition-colors ${
                  !categoria
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                }`}
              >
                {ORIGEN_CORTO[origenActivo === "todos" ? "externa" : origenActivo]}
              </button>
            </>
          )}

          {infoCarpetaActual && (
            <>
              <ChevronRightIcon className="size-4 shrink-0 text-slate-400" />
              {proyecto ? (
                <button
                  type="button"
                  title={infoCarpetaActual.descripcion}
                  onClick={() => cambiarVista({ proyecto: undefined })}
                  className="cursor-pointer truncate rounded-lg px-2 py-1 font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  {infoCarpetaActual.nombre}
                </button>
              ) : (
                <span
                  title={infoCarpetaActual.descripcion}
                  className="truncate rounded-lg bg-slate-200/70 px-2.5 py-1 font-semibold text-slate-900 dark:bg-white/10 dark:text-white"
                >
                  {infoCarpetaActual.nombre}
                </span>
              )}
            </>
          )}

          {proyecto && (
            <>
              <ChevronRightIcon className="size-4 shrink-0 text-slate-400" />
              <span className="max-w-[28rem] truncate rounded-lg bg-slate-200/70 px-2.5 py-1 font-semibold text-slate-900 dark:bg-white/10 dark:text-white">
                {proyecto}
              </span>
            </>
          )}
        </nav>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-initial lg:w-80">
            <SearchIcon
              size={15}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
            />
            <Input
              type="search"
              value={busqueda}
              onChange={(e) => cambiarVista({ busqueda: e.target.value })}
              placeholder="Buscar en la biblioteca"
              aria-label="Buscar en la biblioteca"
              className="h-9 rounded-full border-slate-200/90 bg-white pr-8 pl-9 text-sm shadow-2xs dark:border-white/15 dark:bg-[#121824]"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => cambiarVista({ busqueda: "" })}
                aria-label="Limpiar búsqueda"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <XIcon size={14} />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Diseño de vista"
            className="inline-flex h-9 shrink-0 items-center rounded-full border border-slate-300/80 bg-white p-0.5 shadow-2xs dark:border-white/15 dark:bg-[#121824]"
          >
            <button
              type="button"
              aria-pressed={vista === "lista"}
              title="Vista de lista"
              onClick={() => cambiarVista({ vista: "lista" })}
              className={`inline-flex h-full cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors ${
                vista === "lista"
                  ? "bg-blue-50 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              {vista === "lista" && <CheckIcon className="size-3.5" />}
              <ListIcon className="size-4" />
              <span className="sr-only">Lista</span>
            </button>
            <button
              type="button"
              aria-pressed={vista === "cuadricula"}
              title="Vista de cuadrícula"
              onClick={() => cambiarVista({ vista: "cuadricula" })}
              className={`inline-flex h-full cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors ${
                vista === "cuadricula"
                  ? "bg-blue-50 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              {vista === "cuadricula" && <CheckIcon className="size-3.5" />}
              <LayoutGridIcon className="size-4" />
              <span className="sr-only">Cuadrícula</span>
            </button>
          </div>
        </div>
      </div>

      {/* Chips de filtro al estilo Google Drive */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SelectorBiblioteca
          filtro={filtro}
          origen={origen}
          formato={formato}
          formatosDisponibles={formatosDisponibles}
          enCarpeta={Boolean(categoria)}
          onCambiarFiltro={cambiarFiltro}
          onCambiarOrigen={(nuevo) => cambiarVista({ origen: nuevo, categoria: undefined })}
          onCambiarFormato={(nuevo) => cambiarVista({ formato: nuevo })}
          onLimpiarTodo={limpiarFiltros}
        />

        {infoCarpetaActual && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {proyecto ? "Lo que subas aquí queda en esta carpeta" : infoCarpetaActual.descripcion}
            </p>
            {admin && categoria && esCategoriaDeProyecto(categoria) && !proyecto && (
              <NuevaCarpetaProyecto categoria={categoria} onCreada={(nombre) => cambiarVista({ proyecto: nombre })} />
            )}
          </div>
        )}
      </div>

      {fuentesVisibles.length > 0 && <FuentesHugo fuentes={fuentesVisibles} />}
      {soloFuentes ? null : sinArchivosEnFiltro ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[#121824]">
          <p className="text-sm text-slate-500 dark:text-slate-400">Ningún archivo aplica a este filtro.</p>
          <Button type="button" variant="outline" size="sm" onClick={restablecerTodo}>
            Ver todos los archivos
          </Button>
        </div>
      ) : enCarpetaVacia ? (
        <div className="space-y-1.5 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-white/15 dark:bg-[#121824]">
          <FolderOpenIcon className="mx-auto size-8 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Esta carpeta está vacía</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {categoria
              ? "Sube un archivo estando aquí y queda en esta carpeta."
              : "Sube un archivo y Hugo lo ubica en la carpeta que le corresponde."}
          </p>
        </div>
      ) : archivosVisibles.length === 0 && carpetasVisibles.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[#121824]">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No hay archivos que coincidan con tu búsqueda en esta ubicación.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {(categoria || origen !== "todos") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => cambiarVista({ origen: "todos", categoria: undefined })}
              >
                Buscar en toda la biblioteca
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={restablecerTodo}>
              Restablecer filtros
            </Button>
          </div>
        </div>
      ) : vista === "lista" ? (
        <VistaListaDrive
          carpetas={carpetasVisibles}
          archivos={archivosVisibles}
          filtro={filtro}
          orden={orden}
          mostrarColumnaCarpeta={mostrarCarpetaEnArchivo}
          admin={admin}
          onAlternarOrden={alternarOrden}
          onAbrirCarpeta={abrirCarpeta}
          onEditar={abrirEdicion}
          onRetirado={() => router.refresh()}
        />
      ) : (
        <div className="space-y-6">
          {carpetasVisibles.length > 0 && (
            <section aria-label="Carpetas" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Carpetas
                </h2>
                <span className="text-xs tabular-nums text-slate-400 dark:text-slate-500">
                  {carpetasVisibles.length} {carpetasVisibles.length === 1 ? "carpeta" : "carpetas"}
                </span>
              </div>

              {origen === "todos" && !categoria ? (
                <div className="space-y-4">
                  {ORDEN_ORIGENES.map((claveOrigen) => {
                    const delOrigen = carpetasVisibles.filter((g) => g.origen === claveOrigen);
                    if (delOrigen.length === 0) return null;
                    return (
                      <div key={claveOrigen} className="space-y-2">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {ORIGENES[claveOrigen].nombre}
                        </p>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                          {delOrigen.map((c) => (
                            <TarjetaCarpetaDrive key={c.clave} carpeta={c} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {carpetasVisibles.map((c) => (
                    <TarjetaCarpetaDrive key={c.clave} carpeta={c} />
                  ))}
                </div>
              )}
            </section>
          )}

          {archivosVisibles.length > 0 && (
            <section aria-label="Archivos" className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    Archivos
                  </h2>
                  <button
                    type="button"
                    onClick={alternarOrden}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <span>Nombre</span>
                    {orden === "asc" ? <ArrowUpIcon className="size-3.5" /> : <ArrowDownIcon className="size-3.5" />}
                  </button>
                </div>
                <span className="text-xs tabular-nums text-slate-400 dark:text-slate-500">
                  {archivosVisibles.length} {archivosVisibles.length === 1 ? "archivo" : "archivos"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {archivosVisibles.map((a) => (
                  <TarjetaArchivoDrive
                    key={a.id}
                    archivo={a}
                    href={hrefDocumentoBiblioteca(a.id, filtro)}
                    mostrarCarpeta={mostrarCarpetaEnArchivo}
                    admin={admin}
                    onEditar={abrirEdicion}
                    onRetirado={() => router.refresh()}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {editando && (
        <FormularioDocumento
          key={`${editando.id}-${vezEdicion}`}
          abierto
          onAbierto={(abierto) => {
            if (!abierto) setEditando(null);
          }}
          documento={editando}
          proyectos={proyectosConocidos}
        />
      )}
    </div>
  );
}
