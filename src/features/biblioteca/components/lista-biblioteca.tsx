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
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { useBusquedaEnTexto } from "@/components/estado/busqueda-en-texto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RubberSegment } from "@/components/ui/rubber-segment";
import { buscarTextoBiblioteca } from "../actions";
import { CATEGORIAS, esCategoriaDeProyecto, type CategoriaBiblioteca } from "../domain/categorias";
import {
  FORMATOS_FILTRO,
  filtroBibliotecaSchema,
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
import { FormularioDocumento } from "./formulario-documento";
import { PanelConsultas, TarjetasFuentes } from "./fuentes-hugo";
import { NuevaCarpetaProyecto } from "./nueva-carpeta-proyecto";
import { RaizBiblioteca } from "./raiz-biblioteca";
import { ResultadosBusqueda } from "./resultados-busqueda";
import { SelectorBiblioteca } from "./selector-biblioteca";
import { TarjetaArchivoDrive, TarjetaCarpetaDrive, type CarpetaDrive } from "./tarjeta-archivo-drive";
import { VistaListaDrive } from "./vista-lista-drive";

const TODAS = "todas";

const EXTENSION_DE_FORMATO: Record<string, string> = {
  PDF: ".pdf",
  Word: ".docx",
  Excel: ".xlsx",
};

const PESTANAS = [
  { value: "documentos", label: "Documentos" },
  { value: "consultas", label: "Consultas" },
] as const;

/** Dónde se está. Cada cambio de lugar es una entrada del historial: el botón Atrás vuelve al anterior. */
type Lugar = {
  seccion?: "consultas";
  /** Fuente abierta en la pestaña Consultas. */
  consulta?: string;
  /** Todos los archivos, sin carpeta. */
  ver?: "todos";
  categoria?: CategoriaBiblioteca;
  /** Subcarpeta abierta dentro de una categoría de proyectos. */
  proyecto?: string;
};

type EstadoVista = Lugar & {
  formato: string;
  vista: VistaBiblioteca;
  orden: OrdenBiblioteca;
  busqueda: string;
};

const RAIZ: Lugar = {
  seccion: undefined,
  consulta: undefined,
  ver: undefined,
  categoria: undefined,
  proyecto: undefined,
};

const CLASE_RUTA =
  "cursor-pointer rounded-lg px-2 py-1 font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white";
const CLASE_ACTUAL =
  "max-w-[28rem] truncate rounded-lg bg-slate-200/70 px-2.5 py-1 font-semibold text-slate-900 dark:bg-white/10 dark:text-white";

/** La vista que describe la URL. */
function leerVista(parametros: URLSearchParams): EstadoVista {
  const f = filtroBibliotecaSchema.parse(Object.fromEntries(parametros));
  return {
    seccion: f.seccion,
    consulta: f.consulta,
    ver: f.ver,
    categoria: f.categoria,
    proyecto: f.categoria && esCategoriaDeProyecto(f.categoria) ? f.proyecto : undefined,
    formato: f.formato ?? "todos",
    vista: f.vista ?? "cuadricula",
    orden: f.orden ?? "asc",
    busqueda: f.q ?? "",
  };
}

function filtroDeVista({ busqueda, formato, vista, orden, ...lugar }: EstadoVista): FiltroBiblioteca {
  return {
    ...lugar,
    formato: FORMATOS_FILTRO.includes(formato as FormatoFiltro) ? (formato as FormatoFiltro) : undefined,
    vista: vista === "cuadricula" ? undefined : vista,
    orden: orden === "asc" ? undefined : orden,
    q: busqueda.trim() || undefined,
  };
}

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
 * Vista principal de la biblioteca, en dos pestañas: Documentos (buscador,
 * carpetas y archivos) y Consultas (las fuentes de datos). La raíz de
 * Documentos muestra solo carpetas y lo reciente. Los filtros aparecen al
 * buscar o al entrar a una carpeta, que es cuando hay archivos que filtrar.
 */
export function ListaBiblioteca({
  fuentes,
  grupos,
  filtro: filtroInicial,
  admin = false,
  estadoFuentes,
}: {
  grupos: GrupoBiblioteca[];
  fuentes: FuenteHugo[];
  filtro: FiltroBiblioteca;
  admin?: boolean;
  /** Estado de la sincronización con las fuentes oficiales, junto a las pestañas. */
  estadoFuentes?: ReactNode;
}) {
  const router = useRouter();
  const parametros = useSearchParams();
  const [, startTransition] = useTransition();
  const contenedor = useRef<HTMLDivElement>(null);

  // Modalidad, opción y fase las filtra el servidor. Mientras llega la página
  // nueva, los controles reflejan de inmediato lo elegido.
  const [servidor, setServidor] = useOptimistic<FiltroServidor>({
    modalidad: filtroInicial.modalidad,
    opcion: filtroInicial.opcion,
    fase: filtroInicial.fase,
  });

  // Lo demás lo filtra el navegador y cambia la URL sin volver al servidor.
  const [estado, setEstado] = useState<EstadoVista>(() => leerVista(new URLSearchParams(parametros)));
  const { seccion, consulta, ver, categoria, proyecto, formato, vista, orden, busqueda } = estado;

  useEffect(() => {
    const alVolver = () => {
      if (window.location.pathname === "/biblioteca") setEstado(leerVista(new URLSearchParams(window.location.search)));
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, []);

  const [editando, setEditando] = useState<ArchivoBiblioteca | null>(null);
  const [vezEdicion, setVezEdicion] = useState(0);

  const filtro: FiltroBiblioteca = { ...servidor, ...filtroDeVista(estado) };

  /** Ajusta lo que se ve sin cambiar de lugar. */
  const cambiarVista = (cambio: Partial<Omit<EstadoVista, keyof Lugar>>) => {
    const nuevo = { ...estado, ...cambio };
    setEstado(nuevo);
    window.history.replaceState(null, "", hrefBiblioteca({ ...servidor, ...filtroDeVista(nuevo) }));
  };

  /** Cambia los filtros del servidor y, si hace falta, la vista en la misma navegación. */
  const cambiarServidor = (nuevoServidor: FiltroServidor, nuevo: EstadoVista = estado) => {
    setEstado(nuevo);
    startTransition(() => {
      setServidor(nuevoServidor);
      router.push(hrefBiblioteca({ ...nuevoServidor, ...filtroDeVista(nuevo) }), { scroll: false });
    });
  };

  const cambiarFiltro = (cambio: Partial<Record<keyof FiltroServidor, string>>) =>
    cambiarServidor({
      ...servidor,
      ...Object.fromEntries(Object.entries(cambio).map(([clave, valor]) => [clave, valor === TODAS ? undefined : valor])),
    });

  const hayFiltroServidor = Boolean(servidor.modalidad || servidor.opcion || servidor.fase);

  /** Va a otro lugar. Con `limpiar`, además quita la búsqueda y los filtros. */
  const irA = (lugar: Lugar, limpiar = false) => {
    const nuevo: EstadoVista = { ...estado, ...RAIZ, ...lugar, ...(limpiar ? { busqueda: "", formato: "todos" } : {}) };
    if (limpiar && hayFiltroServidor) cambiarServidor({}, nuevo);
    else {
      setEstado(nuevo);
      window.history.pushState(null, "", hrefBiblioteca({ ...servidor, ...filtroDeVista(nuevo) }));
    }
    if (contenedor.current && contenedor.current.getBoundingClientRect().top < 0) contenedor.current.scrollIntoView();
  };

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
  const enTexto = useBusquedaEnTexto(seccion ? "" : busqueda.trim(), buscarTextoBiblioteca);

  const gruposFiltrados = useMemo(
    () =>
      grupos.map((g) => ({
        ...g,
        archivos: g.archivos.filter((a) => (formato === "todos" || a.formato === formato) && coincideBusqueda(a, termino)),
      })),
    [grupos, formato, termino],
  );

  const hayFiltroEnArchivos = Boolean(termino || formato !== "todos" || hayFiltroServidor);
  const enRaiz = !categoria && !ver && !hayFiltroEnArchivos;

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
          abrir: () => irA({ categoria, proyecto: nombre }),
        }));
    }
    if (!enRaiz) return [];
    return gruposFiltrados.map((g) => ({
      clave: g.categoria,
      nombre: g.nombre,
      descripcion: g.descripcion,
      origen: g.origen,
      cantidad: g.archivos.length,
      abrir: () => irA({ categoria: g.categoria }),
    }));
    // irA cambia en cada render: las carpetas dependen solo de lo que se ve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conSubcarpetas, categoria, carpetasACategoria, archivosDeCarpeta, enRaiz, gruposFiltrados]);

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

  /** Donde busca el buscador: la carpeta abierta y los filtros, sin mirar lo escrito. */
  const archivosEnAlcance = useMemo(
    () =>
      grupos
        .flatMap((g) => g.archivos)
        .filter(
          (a) =>
            (!categoria || a.categoria === categoria) && (!proyecto || a.proyecto === proyecto) && (formato === "todos" || a.formato === formato),
        )
        .sort((a, b) => comparar(a.titulo, b.titulo)),
    [grupos, categoria, proyecto, formato],
  );

  /** Los proyectos que ya tienen subcarpeta, para sugerirlos al editar un archivo. */
  const proyectosConocidos = useMemo(
    () =>
      [
        ...new Set(grupos.flatMap((g) => [...g.carpetas, ...g.archivos.flatMap((a) => (a.proyecto ? [a.proyecto] : []))])),
      ].sort(comparar),
    [grupos],
  );

  // Las consultas acompañan a los archivos al buscar y en la carpeta de precios.
  const fuentesVisibles = fuentes.filter((f) => {
    if (formato !== "todos" || hayFiltroServidor) return false;
    const precios = f.grupo === "Precios y honorarios";
    if (categoria ? !(categoria === "precios" && precios) : !termino) return false;
    const texto = normalizar(
      [
        f.nombre, f.resumen, f.estado, f.detalle, precios ? CATEGORIAS.precios.nombre : "",
        ...f.enlaces.map((e) => e.nombre), ...(f.departamentos ?? []),
      ].join(" "),
    );
    return termino.split(/\s+/).every((palabra) => texto.includes(palabra));
  });
  const sinArchivosEnFiltro = hayFiltroServidor && grupos.every((g) => g.archivos.length === 0);
  const enCarpetaVacia =
    Boolean(categoria) && !hayFiltroEnArchivos && archivosVisibles.length === 0 && carpetasVisibles.length === 0;

  const limpiarFiltros = () => {
    if (hayFiltroServidor) cambiarServidor({}, { ...estado, formato: "todos" });
    else cambiarVista({ formato: "todos" });
  };

  const abrirConsulta = (id?: string) => irA({ seccion: "consultas", consulta: id }, true);

  const abrirEdicion = (archivo: ArchivoBiblioteca) => {
    setEditando(archivo);
    setVezEdicion((v) => v + 1);
  };

  const alternarOrden = () => {
    cambiarVista({ orden: orden === "asc" ? "desc" : "asc" });
  };

  const infoCarpetaActual = categoria ? CATEGORIAS[categoria] : null;
  const mostrarCarpetaEnArchivo = !categoria;

  const sinCoincidencias = (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[#121824]">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        No hay archivos que coincidan con tu búsqueda en esta ubicación.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {categoria && (
          <Button type="button" variant="outline" size="sm" onClick={() => irA({})}>
            Buscar en toda la biblioteca
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={() => irA({ ver: "todos" }, true)}>
          Ver todos los archivos
        </Button>
      </div>
    </div>
  );

  const pestanas = (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <RubberSegment
        aria-label="Secciones de la biblioteca"
        items={[...PESTANAS]}
        value={seccion ?? "documentos"}
        onChange={(p) => irA(p === "consultas" ? { seccion: "consultas" } : {}, true)}
      />
      {estadoFuentes}
    </div>
  );

  if (seccion === "consultas") {
    return (
      <div ref={contenedor} className="space-y-6">
        {pestanas}
        <PanelConsultas fuentes={fuentes} abierta={consulta} onAbrir={abrirConsulta} />
      </div>
    );
  }

  return (
    <div ref={contenedor} className="space-y-5">
      {pestanas}

      <div className="relative">
        <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-slate-400" />
        <Input
          type="search"
          value={busqueda}
          onChange={(e) => cambiarVista({ busqueda: e.target.value })}
          placeholder={infoCarpetaActual ? `Buscar en ${proyecto ?? infoCarpetaActual.nombre}` : "Busca un documento o tema"}
          aria-label={infoCarpetaActual ? `Buscar en ${proyecto ?? infoCarpetaActual.nombre}` : "Buscar en la biblioteca"}
          className="h-12 rounded-full border-slate-200/90 bg-white pr-11 pl-11 text-base shadow-2xs transition-[border-color,box-shadow] focus-visible:border-slate-400 focus-visible:shadow-sm focus-visible:ring-0 md:text-base dark:border-white/15 dark:focus-visible:border-white/40 dark:bg-[#121824] [&::-webkit-search-cancel-button]:hidden"
        />
        {busqueda && (
          <button
            type="button"
            onClick={() => cambiarVista({ busqueda: "" })}
            aria-label="Limpiar búsqueda"
            className="absolute top-1/2 right-3.5 -translate-y-1/2 cursor-pointer rounded-full p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <XIcon size={16} />
          </button>
        )}
      </div>

      {!enRaiz && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Ruta en la biblioteca" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
              <button type="button" onClick={() => irA({}, true)} className={`inline-flex items-center gap-1.5 ${CLASE_RUTA}`}>
                <FolderOpenIcon className="size-4 shrink-0 text-slate-400 dark:text-slate-500" />
                Biblioteca
              </button>
              <ChevronRightIcon className="size-4 shrink-0 text-slate-400" />
              {proyecto && categoria && infoCarpetaActual ? (
                <>
                  <button type="button" title={infoCarpetaActual.descripcion} onClick={() => irA({ categoria })} className={`truncate ${CLASE_RUTA}`}>
                    {infoCarpetaActual.nombre}
                  </button>
                  <ChevronRightIcon className="size-4 shrink-0 text-slate-400" />
                  <span aria-current="page" className={CLASE_ACTUAL}>{proyecto}</span>
                </>
              ) : (
                <span aria-current="page" className={CLASE_ACTUAL}>
                  {infoCarpetaActual?.nombre ?? (hayFiltroEnArchivos ? "Resultados" : "Todos los archivos")}
                </span>
              )}
            </nav>

            {/* Los resultados de una búsqueda van siempre en lista, con su extracto. */}
            {!termino && (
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
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <SelectorBiblioteca
              filtro={filtro}
              formato={formato}
              formatosDisponibles={formatosDisponibles}
              onCambiarFiltro={cambiarFiltro}
              onCambiarFormato={(nuevo) => cambiarVista({ formato: nuevo })}
              onLimpiarTodo={limpiarFiltros}
            />

            {infoCarpetaActual && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {proyecto ? "Lo que subas aquí queda en esta carpeta" : infoCarpetaActual.descripcion}
                </p>
                {admin && categoria && esCategoriaDeProyecto(categoria) && !proyecto && (
                  <NuevaCarpetaProyecto categoria={categoria} onCreada={(nombre) => irA({ categoria, proyecto: nombre })} />
                )}
              </div>
            )}
          </div>
        </>
      )}

      {fuentesVisibles.length > 0 && (
        <section aria-label="Consultas" className="space-y-3">
          <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">Consultas</h2>
          <TarjetasFuentes fuentes={fuentesVisibles} onAbrir={abrirConsulta} />
        </section>
      )}

      {enRaiz ? (
        <RaizBiblioteca carpetas={carpetasVisibles} archivos={archivosVisibles} filtro={filtro} onVerTodos={() => irA({ ver: "todos" })} />
      ) : sinArchivosEnFiltro ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[#121824]">
          <p className="text-sm text-slate-500 dark:text-slate-400">Ningún archivo aplica a este filtro.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => irA({ ver: "todos" }, true)}>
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
      ) : termino ? (
        <ResultadosBusqueda
          archivos={archivosEnAlcance}
          coincideFicha={(a) => coincideBusqueda(a, termino)}
          busqueda={enTexto}
          filtro={filtro}
          admin={admin}
          vacio={fuentesVisibles.length > 0 ? null : sinCoincidencias}
          onEditar={abrirEdicion}
          onRetirado={() => router.refresh()}
        />
      ) : archivosVisibles.length === 0 && carpetasVisibles.length === 0 ? (
        sinCoincidencias
      ) : vista === "lista" ? (
        <VistaListaDrive
          carpetas={carpetasVisibles}
          archivos={archivosVisibles}
          filtro={filtro}
          orden={orden}
          mostrarColumnaCarpeta={mostrarCarpetaEnArchivo}
          admin={admin}
          onAlternarOrden={alternarOrden}
          onAbrirCarpeta={(c) => irA({ categoria: c })}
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

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {carpetasVisibles.map((c) => (
                  <TarjetaCarpetaDrive key={c.clave} carpeta={c} />
                ))}
              </div>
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
