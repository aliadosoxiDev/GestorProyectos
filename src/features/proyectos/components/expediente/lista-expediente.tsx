"use client";

import { BookOpen, ChevronRight, Download, EllipsisVerticalIcon, Loader2, Search, SlidersHorizontal, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { agruparExpediente, normalizarNombre } from "../../domain/organizar-expediente";
import { buscarTextoExpediente, clasificarPendientes } from "../../actions";
import { esHojaDeCalculo, extensionArchivo } from "@/lib/hojas-calculo";
import { BOTON_AGENTE } from "@/components/hugo/agente-hugo";
import { useRefrescoPeriodico } from "@/components/estado/auto-refresco";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { GlideSelect } from "@/components/ui/glide-select";
import { formatoTamano } from "@/lib/formato";
import { cn } from "@/lib/utils";
import type { CoincidenciaTexto, DocumentoVisor, TrozoExtracto } from "@/features/proyectos/types";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { IconoDrive } from "@/features/proyectos/components/icono-drive";
import { DecisionEliminadoDrive } from "./decision-eliminado-drive";
import { useQuitarDocumento } from "./quitar-documento";
import { VisorDocumentoModal } from "./visor-documento-modal";

const OPCIONES_COBERTURA = [
  { value: "", label: "Última evaluación" },
  { value: "lotes", label: "Revisados por lotes" },
  { value: "recortado", label: "Texto recortado" },
  { value: "omitido", label: "Omitidos" },
  { value: "sin_texto", label: "Sin texto legible" },
  { value: "texto", label: "Texto sin recorte adicional" },
  { value: "archivo", label: "Archivo original" },
  { value: "referencia", label: "Referencia" },
];

/** Con pocos archivos se ven todos los grupos abiertos. */
const MAXIMO_TODO_ABIERTO = 12;

/** Archivos de un grupo que se muestran antes de pedir el resto. */
const ARCHIVOS_POR_GRUPO = 100;

/** Espera desde la última tecla antes de buscar dentro de los documentos. */
const ESPERA_BUSQUEDA_MS = 400;

/** Con menos letras casi todos los documentos coinciden. Con tres ya sirven siglas como MGA o APU. */
const MINIMO_BUSQUEDA_TEXTO = 3;

type ResultadoTexto = { consulta: string; coincidencias: CoincidenciaTexto[] | null };

/** Los documentos cuyo texto coincide con la consulta, por relevancia. Espera a que la persona deje de escribir. */
function useBusquedaEnTexto(proyectoId: string, consulta: string) {
  const [resultado, setResultado] = useState<ResultadoTexto | null>(null);
  const activa = consulta.length >= MINIMO_BUSQUEDA_TEXTO;

  useEffect(() => {
    if (!activa) return;
    let vigente = true;
    const espera = setTimeout(() => {
      buscarTextoExpediente(proyectoId, consulta).then(
        (coincidencias) => vigente && setResultado({ consulta, coincidencias }),
        () => vigente && setResultado({ consulta, coincidencias: null }),
      );
    }, ESPERA_BUSQUEDA_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [activa, consulta, proyectoId]);

  const actual = activa && resultado?.consulta === consulta ? resultado : null;
  return { coincidencias: actual?.coincidencias ?? [], buscando: activa && !actual, error: actual !== null && actual.coincidencias === null };
}

/**
 * Los documentos del expediente, agrupados por categoría. Al hacer clic en
 * cualquiera se abre el visor, que recorre los documentos en el orden de la lista.
 */
export function ListaExpediente({
  proyectoId,
  documentos,
  clasificacionDisponible,
}: {
  clasificacionDisponible: boolean;
  proyectoId: string;
  documentos: DocumentoVisor[];
}) {
  const [consulta, setConsulta] = useState("");
  const [verFiltros, setVerFiltros] = useState(false);
  const [municipio, setMunicipio] = useState("");
  const [formato, setFormato] = useState("");
  const [estado, setEstado] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const busqueda = useBusquedaEnTexto(proyectoId, consulta.trim());

  const clave = normalizarNombre(consulta);
  const municipios = new Set(documentos.flatMap((d) => d.ficha?.municipios ?? []));
  const formatos = new Set(documentos.map((d) => extensionArchivo(d.nombre)).filter(Boolean));
  const pendientes = documentos.filter((d) => !d.esReferencia && !d.ficha && d.estadoTexto === "texto").length;
  const filtrados = documentos.filter((d) =>
    (!municipio || d.ficha?.municipios.includes(municipio)) &&
    (!formato || extensionArchivo(d.nombre) === formato) &&
    (!estado || d.cobertura === estado),
  );
  // Al buscar importa por qué salió cada archivo: primero los que coinciden por el nombre.
  const buscandoTexto = consulta.trim() !== "";
  const porNombre = new Set(clave ? filtrados.filter((d) => normalizarNombre(d.nombre).includes(clave)) : []);
  const porId = new Map(filtrados.map((d) => [d.id, d]));
  // Las hojas de cálculo van después: suelen coincidir por una celda suelta.
  const porTexto = (relacionado: boolean) => busqueda.coincidencias.flatMap((c) => {
    const d = porId.get(c.id);
    return d && c.relacionado === relacionado && !porNombre.has(d) ? [d] : [];
  }).sort((a, b) => Number(esHojaDeCalculo(null, a.nombre)) - Number(esHojaDeCalculo(null, b.nombre)));
  const extractos = new Map(busqueda.coincidencias.map((c) => [c.id, c.extracto]));
  const grupos = buscandoTexto
    ? [
        { categoria: "Coinciden por el nombre", documentos: [...porNombre] },
        { categoria: "Lo mencionan en su contenido", documentos: porTexto(false) },
        { categoria: "Tratan un tema relacionado", documentos: porTexto(true) },
      ].filter((g) => g.documentos.length > 0)
    : agruparExpediente(filtrados);
  const enOrden = grupos.flatMap((g) => g.documentos);
  const indice = enOrden.findIndex((d) => d.id === abierto);
  const filtrosActivos = [municipio, formato, estado].filter(Boolean).length;
  const filtrando = buscandoTexto || filtrosActivos > 0;

  function limpiar() {
    setConsulta("");
    setMunicipio("");
    setFormato("");
    setEstado("");
  }

  return (
    // El margen de arriba deja ver completo el borde de foco del buscador, que la cabecera fija taparía.
    <div className="space-y-3 pt-1">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <input
              type="search"
              maxLength={120}
              aria-label="Buscar por nombre o contenido"
              placeholder="Buscar por nombre o contenido"
              className="h-9 w-full rounded-lg border bg-background pr-3 pl-9 text-sm [&::-webkit-search-cancel-button]:hidden"
              value={consulta}
              onChange={(e) => setConsulta(e.target.value)}
            />
          </div>
          <Button type="button" variant="outline" size="lg" aria-expanded={verFiltros} onClick={() => setVerFiltros(!verFiltros)}>
            <SlidersHorizontal />
            {filtrosActivos > 0 ? `Filtros (${filtrosActivos})` : "Filtros"}
          </Button>
        </div>
        {verFiltros && (
          <div className="flex flex-wrap items-center gap-2">
            {municipios.size > 0 && (
              <GlideSelect ariaLabel="Municipio identificado por Hugo" searchable menuWidth={240} value={municipio} onChange={setMunicipio}
                options={[{ value: "", label: "Todos los municipios" }, ...[...municipios].sort((a, b) => a.localeCompare(b, "es"))]} />
            )}
            <GlideSelect ariaLabel="Formato" value={formato} onChange={setFormato}
              options={[{ value: "", label: "Todos los formatos" }, ...[...formatos].sort().map((f) => ({ value: f, label: f.toUpperCase() }))]} />
            {documentos.some((d) => d.cobertura) && (
              <GlideSelect ariaLabel="Cobertura en la última evaluación" menuWidth={240} value={estado} onChange={setEstado} options={OPCIONES_COBERTURA} />
            )}
          </div>
        )}
        {filtrando && (
          <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
            <span aria-live="polite">{enOrden.length} de {documentos.length} archivos</span>
            {busqueda.buscando && (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 size={12} className="motion-safe:animate-spin" aria-hidden />
                Buscando dentro de los documentos
              </span>
            )}
            {busqueda.error && <span role="alert">No se pudo buscar dentro de los documentos. Solo se buscó por nombre.</span>}
            <button type="button" onClick={limpiar} className="cursor-pointer font-medium text-foreground underline-offset-2 hover:underline">
              Limpiar
            </button>
          </div>
        )}
      </div>

      {clasificacionDisponible && (
        // Se oculta sin desmontarse: guarda el avance del lote en curso.
        <div hidden={filtrando}>
          <EstadoClasificacion key={proyectoId} proyectoId={proyectoId} documentos={documentos} pendientes={pendientes} />
        </div>
      )}

      {grupos.length > 0 ? (
        <div className="divide-y divide-slate-200 overflow-clip rounded-xl border border-slate-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#121824]">
          {grupos.map((g, i) => (
            <GrupoDocumentos
              // Al buscar o filtrar los grupos vuelven a empezar, abiertos.
              // Si ninguno coincide por el nombre, los del contenido se abren.
              key={`${g.categoria}-${filtrando}-${porNombre.size > 0}`}
              proyectoId={proyectoId}
              categoria={g.categoria}
              documentos={g.documentos}
              extractos={extractos}
              abiertoAlInicio={i === 0 || (filtrando && !buscandoTexto) || documentos.length <= MAXIMO_TODO_ABIERTO}
              onAbrir={setAbierto}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
          {busqueda.buscando ? "Buscando dentro de los documentos…" : "No hay archivos que coincidan con la búsqueda."}
        </p>
      )}

      <VisorDocumentoModal
        proyectoId={proyectoId}
        documentos={enOrden}
        indice={indice >= 0 ? indice : null}
        onIndiceChange={(i) => setAbierto(i === null ? null : (enOrden[i]?.id ?? null))}
      />
    </div>
  );
}

function GrupoDocumentos({
  proyectoId,
  categoria,
  documentos,
  extractos,
  abiertoAlInicio,
  onAbrir,
}: {
  proyectoId: string;
  categoria: string;
  documentos: DocumentoVisor[];
  /** Al buscar, dónde coincide el texto de cada documento. */
  extractos: Map<string, TrozoExtracto[]>;
  abiertoAlInicio: boolean;
  onAbrir: (documentoId: string) => void;
}) {
  const porDecidir = documentos.filter((d) => d.eliminadoEnDrive).length;
  const [abierto, setAbierto] = useState(abiertoAlInicio || porDecidir > 0);
  const [completo, setCompleto] = useState(false);
  const seccionRef = useRef<HTMLElement>(null);
  const mostrados = completo ? documentos : documentos.slice(0, ARCHIVOS_POR_GRUPO);

  function alternar() {
    setAbierto(!abierto);
    // Al plegar un grupo desde su título pegado, la vista vuelve a donde queda el título.
    if (abierto) requestAnimationFrame(() => seccionRef.current?.scrollIntoView({ block: "nearest" }));
  }

  return (
    <section
      ref={seccionRef}
      aria-label={categoria}
      className="scroll-mt-[calc(var(--tope-secciones,0px)+var(--alto-seccion,0px))]"
    >
      {/* Se mete 2px bajo la cabecera de la sección: al ras, el redondeo deja una rendija por donde asoman las filas. */}
      <h3
        className={cn(
          "sticky top-[calc(var(--tope-secciones,0px)+var(--alto-seccion,0px)-2px)] z-1 border-b bg-white dark:bg-[#121824]",
          abierto ? "border-slate-100 dark:border-white/5" : "border-transparent",
        )}
      >
        <button
          type="button"
          aria-expanded={abierto}
          onClick={alternar}
          className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-slate-900 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset dark:text-slate-100 dark:hover:bg-white/5"
        >
          <ChevronRight className={cn("size-4 shrink-0 text-slate-400 transition-transform motion-reduce:transition-none", abierto && "rotate-90")} aria-hidden />
          <span className="min-w-0 flex-1 truncate">{categoria}</span>
          {porDecidir > 0 && <span className="text-xs text-amber-800 dark:text-amber-300">{porDecidir} por decidir</span>}
          <span className="text-xs font-normal text-slate-500 tabular-nums dark:text-slate-400">{documentos.length}</span>
        </button>
      </h3>
      {abierto && (
        <>
          <ul className="px-1.5 py-1.5">
            {mostrados.map((d) => (
              <FilaDocumento key={d.id} proyectoId={proyectoId} documento={d} extracto={extractos.get(d.id)} onAbrir={() => onAbrir(d.id)} />
            ))}
          </ul>
          {mostrados.length < documentos.length && (
            <Button type="button" className="mb-1.5 w-full" variant="ghost" size="sm" onClick={() => setCompleto(true)}>
              Mostrar los {documentos.length - mostrados.length} restantes
            </Button>
          )}
        </>
      )}
    </section>
  );
}

function FilaDocumento({ proyectoId, documento: d, extracto, onAbrir }: {
  proyectoId: string; documento: DocumentoVisor; extracto?: TrozoExtracto[]; onAbrir: () => void;
}) {
  const { pendiente, quitar } = useQuitarDocumento({ proyectoId, documentoId: d.id, nombre: d.nombre });

  return (
    <li className={cn("rounded-lg hover:bg-slate-100/70 dark:hover:bg-white/5", pendiente && "opacity-50")}>
      <div className="flex items-center gap-1 pr-1">
        <button
          type="button"
          onClick={onAbrir}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <IconoDocumento nombre={d.nombre} className="mt-0.5" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-slate-900 dark:text-slate-100" title={d.nombre}>{d.nombre}</span>
            {extracto ? (
              <span className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                {extracto.map((t, i) => t.coincide
                  ? <mark key={i} className="bg-transparent font-semibold text-slate-900 dark:text-slate-100">{t.texto}</mark>
                  : t.texto)}
              </span>
            ) : d.esReferencia ? (
              <span className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <BookOpen size={12} className="mt-0.5 shrink-0" aria-hidden />
                Documento de la biblioteca de referencia. Hugo ya lo conoce y no lo cuenta como soporte, puedes quitarlo.
              </span>
            ) : d.ficha ? (
              <span className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400" title={d.ficha.resumen}>
                {d.ficha.resumen} {d.ficha.muestra && "(Muestra del texto)"}
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 items-center gap-x-2 pt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {d.origen === "drive" && (
              <span title="Viene de la carpeta de Google Drive. Se cambia en Drive.">
                <IconoDrive className="size-3" />
                <span className="sr-only">Viene de Google Drive</span>
              </span>
            )}
            {d.numero !== undefined && d.numero > 1 && <span title="Versión actual">v{d.numero}</span>}
            <span>{formatoTamano(d.tamanoBytes)}</span>
          </span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label={`Acciones de ${d.nombre}`} disabled={pendiente} className="text-slate-400 dark:text-slate-500" />
            }
          >
            {pendiente ? <Loader2 className="animate-spin" /> : <EllipsisVerticalIcon />}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuItem render={<a href={`/api/proyectos/${proyectoId}/documentos/${d.id}`} />}>
              <Download />
              Descargar
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={quitar}>
              <Trash2Icon />
              Quitar del expediente
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {d.eliminadoEnDrive && (
        <div className="pr-2 pb-1.5 pl-8.5 text-xs">
          <DecisionEliminadoDrive proyectoId={proyectoId} documentoId={d.id} />
        </div>
      )}
    </li>
  );
}

function EstadoClasificacion({ proyectoId, documentos, pendientes }: {
  proyectoId: string; documentos: DocumentoVisor[]; pendientes: number;
}) {
  const router = useRouter();
  const [enviando, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState("");
  const [lote, setLote] = useState<Set<string> | null>(null);

  // Pueden terminar de extraerse más archivos mientras Hugo trabaja en este lote.
  const vigentes = documentos.filter((d) => d.versionActualId && lote?.has(d.versionActualId));
  const listos = vigentes.filter((d) => d.ficha).length;
  const total = vigentes.length;
  const activo = listos < total;

  useRefrescoPeriodico(activo, 10_000);
  useEffect(() => {
    if (!activo) return;
    const espera = setTimeout(() => {
      setLote(null);
      setMensaje("Sin avances en tres minutos. Hugo podría seguir trabajando. Revisa los pendientes antes de reintentar.");
    }, 180_000);
    return () => clearTimeout(espera);
  }, [activo, listos, total]);

  function clasificar() {
    setMensaje("");
    setLote(null);
    iniciar(async () => {
      try {
        const versiones = await clasificarPendientes(proyectoId);
        if (versiones.length) setLote(new Set(versiones));
        else setMensaje("No quedan archivos pendientes.");
      } catch {
        setMensaje("No se pudo completar el envío. Intenta de nuevo.");
      }
      router.refresh();
    });
  }

  if (activo) {
    return (
      <div className="space-y-2 rounded-xl bg-blue-50 px-3 py-2.5 text-xs text-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
        <div role="status" className="flex flex-wrap items-center gap-2 font-semibold">
          <OrbeHugo className="size-5" />
          {listos ? "Hugo está clasificando los archivos" : "En cola para que Hugo clasifique los archivos"}
          <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden />
          <span className="ml-auto tabular-nums">{listos} de {total} clasificados</span>
        </div>
        <progress aria-label="Clasificación del lote" className="block h-1.5 w-full overflow-hidden rounded-full accent-blue-600" value={listos} max={total} />
      </div>
    );
  }

  if (pendientes === 0 && !mensaje) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
      <p role="status">
        {mensaje || (pendientes === 1 ? "Hugo puede leer y ordenar 1 archivo por su contenido." : `Hugo puede leer y ordenar ${pendientes} archivos por su contenido.`)}
      </p>
      {pendientes > 0 && (
        <button type="button" className={BOTON_AGENTE.secundario} disabled={enviando} onClick={clasificar}>
          {enviando ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <OrbeHugo className="size-4" />}
          {enviando ? "Enviando…" : "Clasificar con Hugo"}
        </button>
      )}
    </div>
  );
}
