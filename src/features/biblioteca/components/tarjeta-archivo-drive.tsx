"use client";

import {
  ChevronRightIcon,
  DownloadIcon,
  EllipsisVerticalIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FolderIcon,
  PencilLineIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThoughtLine } from "@/components/ui/thought-line";
import { eliminarDocumentoBiblioteca } from "../actions";
import type { OrigenBiblioteca } from "../domain/categorias";
import type { ArchivoBiblioteca } from "../server/biblioteca";
import { MODALIDAD_CORTA } from "./selector-biblioteca";

export type EstadoTarjeta = "ubicando" | "no_lee" | "revisar" | null;

/** Estado especial de un archivo subido mientras Hugo lo ubica o cuando requiere revisión. */
export function estadoTarjeta(a: ArchivoBiblioteca): EstadoTarjeta {
  if (!a.subido) return null;
  if (a.subido.estado === null) return "ubicando";
  if (a.subido.estado !== "texto") return "no_lee";
  return a.subido.ubicacionPendiente ? "revisar" : null;
}

/** La ART o el DNP dejaron de publicarlo. Hugo lo sigue usando, pero puede no estar vigente. */
export function RetiradoBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-medium text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-400/20">
      <TriangleAlertIcon className="size-3 shrink-0" aria-hidden />
      Retirado de la fuente
    </span>
  );
}

/** Lo que conviene saber de un archivo antes de abrirlo o descargarlo: si se retiró y cómo va su lectura. */
export function AvisosArchivo({ archivo, compacto = false }: { archivo: ArchivoBiblioteca; compacto?: boolean }) {
  const estado = estadoTarjeta(archivo);
  const retirado = archivo.sincronizacion?.retirado ?? false;
  if (!estado && !retirado) return null;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1">
      {retirado && <RetiradoBadge />}
      <EstadoArchivoBadge estado={estado} compacto={compacto} />
    </span>
  );
}

/** Modalidad, vinculación y fase a las que aplica. Van todas: la fase es lo que distingue anexos casi iguales. */
export function EtiquetasAlcance({ archivo }: { archivo: ArchivoBiblioteca }) {
  return archivo.aplicaA.map((item) => (
    <span
      key={item}
      className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/70 dark:bg-white/8 dark:text-slate-300 dark:ring-white/10"
    >
      {MODALIDAD_CORTA[item] ?? item}
    </span>
  ));
}

function EstadoArchivoBadge({ estado, compacto = false }: { estado: EstadoTarjeta; compacto?: boolean }) {
  if (estado === "ubicando") {
    return (
      <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-blue-200/90 bg-white px-2 py-0.5 shadow-2xs dark:border-blue-400/25 dark:bg-[#1e2027]">
        <OrbeHugo className="size-3.5 shrink-0" />
        <ThoughtLine
          label={compacto ? "Ubicando…" : "Hugo lo está ubicando…"}
          working
          glyph="none"
          showTimer={false}
          collapsible={false}
          fontSize={11}
          className="text-slate-700 dark:text-slate-200"
        />
      </span>
    );
  }
  if (estado === "no_lee") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-medium text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20">
        <OrbeHugo className="size-3 shrink-0" />
        <span>Hugo no lo lee</span>
      </span>
    );
  }
  if (estado === "revisar") {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20">
        Ubicación por revisar
      </span>
    );
  }
  return null;
}

/** Menú de acciones estilo Drive (tres puntos) compartido entre cuadrícula y lista. */
export function MenuArchivo({
  archivo: a,
  href,
  admin,
  onEditar,
  onRetirado,
}: {
  archivo: ArchivoBiblioteca;
  href: string;
  admin: boolean;
  onEditar: (archivo: ArchivoBiblioteca) => void;
  onRetirado: () => void;
}) {
  const [pendiente, iniciar] = useTransition();
  const sinEditar = a.subido?.estado === null || a.subido?.estado === "danado";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={pendiente}
            aria-label={`Más acciones para ${a.titulo}`}
            className="shrink-0 rounded-full text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
          />
        }
      >
        <EllipsisVerticalIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem render={<Link href={href} />}>
          <FileTextIcon />
          <span>Ver documento</span>
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={`/api/referencia/${a.id}/vista?v=${a.versionVista}`} target="_blank" rel="noreferrer" />}>
          <ExternalLinkIcon />
          <span>Abrir aparte</span>
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={`/api/referencia/${a.id}`} />}>
          <DownloadIcon />
          <span>Descargar {a.extension}</span>
        </DropdownMenuItem>

        {admin && a.subido && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={sinEditar}
              onClick={() => onEditar(a)}
            >
              <PencilLineIcon />
              <span>Editar datos</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              disabled={pendiente}
              onClick={() => {
                if (!window.confirm(`¿Retirar "${a.titulo}" de la biblioteca? Hugo dejará de consultarlo.`)) return;
                iniciar(async () => {
                  try {
                    await eliminarDocumentoBiblioteca(a.id);
                    onRetirado();
                  } catch {
                    window.alert(`No se pudo retirar "${a.titulo}". Inténtalo de nuevo.`);
                  }
                });
              }}
            >
              <Trash2Icon />
              <span>Retirar</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Una carpeta que se puede abrir: una categoría o, dentro de las de proyectos, un proyecto. */
export type CarpetaDrive = {
  clave: string;
  nombre: string;
  descripcion: string;
  origen: OrigenBiblioteca;
  /** Cuántos archivos tiene. */
  cantidad: number;
  abrir: () => void;
};

/** Carpeta compacta estilo Google Drive. En la raíz cuenta además qué guarda. Vacía, se atenúa. */
export function TarjetaCarpetaDrive({ carpeta, conDescripcion = false }: { carpeta: CarpetaDrive; conDescripcion?: boolean }) {
  const esPropia = carpeta.origen === "propia";

  return (
    <button
      type="button"
      title={carpeta.descripcion}
      onClick={carpeta.abrir}
      className={`group flex w-full cursor-pointer gap-3 rounded-xl border px-3.5 text-left transition-all hover:border-slate-300 hover:bg-[#eaf0f8] hover:shadow-2xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:hover:border-white/20 dark:hover:bg-[#192234] ${
        conDescripcion ? "items-start py-3" : "items-center py-2.5"
      } ${
        carpeta.cantidad === 0
          ? "border-dashed border-slate-300/80 bg-transparent dark:border-white/15"
          : "border-slate-200/80 bg-[#f3f6fc]/85 dark:border-white/10 dark:bg-[#141b29]"
      }`}
    >
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${
          carpeta.cantidad === 0
            ? "bg-slate-100 text-slate-400 dark:bg-white/5 dark:text-slate-500"
            : esPropia
            ? "bg-blue-100/80 text-azul-marca dark:bg-blue-500/15 dark:text-azul-claro-marca"
            : "bg-slate-200/75 text-slate-600 dark:bg-white/10 dark:text-slate-300"
        }`}
      >
        <FolderIcon className="size-4.5 fill-current" />
      </span>

      <div className="min-w-0 flex-1">
        <p className={`text-[13.5px] font-medium text-slate-800 dark:text-slate-100 ${conDescripcion ? "" : "truncate"}`}>{carpeta.nombre}</p>
        {conDescripcion && (
          <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{carpeta.descripcion}</p>
        )}
        <p className={`text-[11px] tabular-nums text-slate-500 dark:text-slate-400 ${conDescripcion ? "mt-1" : ""}`}>{cantidadArchivos(carpeta.cantidad)}</p>
      </div>

      <ChevronRightIcon className="size-4 shrink-0 self-center text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 dark:text-slate-500" />
    </button>
  );
}

export function cantidadArchivos(n: number) {
  return n === 0 ? "Vacía" : `${n} ${n === 1 ? "archivo" : "archivos"}`;
}

const ANCHO_MINIATURA = 720;

/** Tarjeta de archivo estilo Google Drive con cabecera compacta y previsualización real del documento. */
export function TarjetaArchivoDrive({
  archivo: a,
  href,
  mostrarCarpeta = false,
  admin,
  onEditar,
  onRetirado,
}: {
  archivo: ArchivoBiblioteca;
  href: string;
  mostrarCarpeta?: boolean;
  admin: boolean;
  onEditar: (archivo: ArchivoBiblioteca) => void;
  onRetirado: () => void;
}) {
  const estado = estadoTarjeta(a);

  return (
    <article
      className={`group flex flex-col rounded-xl border p-2.5 transition-all hover:shadow-xs ${
        estado === "ubicando"
          ? "border-blue-300/80 bg-blue-50/50 ring-1 ring-blue-500/15 hover:border-blue-400 dark:border-blue-400/30 dark:bg-blue-950/20 dark:ring-blue-400/10"
          : "border-slate-200/80 bg-[#f3f6fc]/85 hover:border-slate-300 hover:bg-[#eaf0f8] dark:border-white/10 dark:bg-[#141b29] dark:hover:border-white/20 dark:hover:bg-[#192234]"
      }`}
    >
      <div className="flex flex-1 items-start gap-2 px-1 pb-2">
        <IconoDocumento nombre={a.archivo} className="mt-0.5 size-4 shrink-0" />
        <Link
          href={href}
          title={a.titulo}
          className="line-clamp-2 min-w-0 flex-1 text-[13px] font-medium text-slate-800 hover:text-slate-950 dark:text-slate-100 dark:hover:text-white"
        >
          {a.titulo}
        </Link>
        <div className="flex shrink-0 items-center gap-0.5">
          <a
            href={`/api/referencia/${a.id}`}
            aria-label={`Descargar el original de ${a.titulo}`}
            title={`Descargar ${a.extension}`}
            className="hidden size-6 items-center justify-center rounded-full text-slate-500 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-slate-200/70 hover:text-slate-900 sm:inline-flex dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <DownloadIcon className="size-3.5" />
          </a>
          <MenuArchivo archivo={a} href={href} admin={admin} onEditar={onEditar} onRetirado={onRetirado} />
        </div>
      </div>

      <Link
        href={href}
        title={a.descripcion}
        className="relative block h-44 overflow-hidden rounded-lg border border-slate-200/80 bg-white transition-colors group-hover:border-slate-300/80 dark:border-white/10 dark:group-hover:border-white/15"
      >
        <MiniaturaDocumento id={a.id} titulo={a.titulo} versionVista={a.versionVista} />

        <div className="pointer-events-none absolute top-2 left-2 z-10 max-w-[calc(100%-1rem)]">
          <AvisosArchivo archivo={a} compacto />
        </div>
      </Link>

      <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {a.aplicaA.length > 0 ? (
            <EtiquetasAlcance archivo={a} />
          ) : mostrarCarpeta ? (
            <span className="truncate rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200/70 dark:bg-white/8 dark:text-slate-300 dark:ring-white/10">
              {a.categoriaNombre}
            </span>
          ) : (
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Alcance general</span>
          )}
        </div>

        <span className="shrink-0 text-[10px] font-medium text-slate-500 dark:text-slate-400">
          {a.version ? `v. ${a.version}` : a.formato}
        </span>
      </div>
    </article>
  );
}

/**
 * Carga la vista previa en miniatura solo cuando la tarjeta entra cerca de la
 * pantalla y la escala al ancho real del marco.
 */
function MiniaturaDocumento({ id, titulo, versionVista }: Pick<ArchivoBiblioteca, "id" | "titulo" | "versionVista">) {
  const marco = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [cargada, setCargada] = useState(false);
  const [escala, setEscala] = useState(0.32);

  useEffect(() => {
    const el = marco.current;
    if (!el) return;

    const actualizarEscala = () => {
      if (el.clientWidth > 0) setEscala(el.clientWidth / ANCHO_MINIATURA);
    };
    actualizarEscala();

    const ro = new ResizeObserver(actualizarEscala);
    ro.observe(el);

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "250px" },
    );
    io.observe(el);

    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <div ref={marco} className="relative h-full w-full overflow-hidden bg-white select-none">
      {!cargada && (
        <div className="space-y-2.5 p-3.5" aria-hidden>
          <div className="h-2.5 w-2/3 animate-pulse rounded bg-slate-200/80" />
          <div className="space-y-1.5">
            <div className="h-2 w-full animate-pulse rounded bg-slate-100" />
            <div className="h-2 w-5/6 animate-pulse rounded bg-slate-100" />
            <div className="h-2 w-4/6 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            <div className="h-8 animate-pulse rounded bg-slate-100/90" />
            <div className="h-8 animate-pulse rounded bg-slate-100/90" />
            <div className="h-8 animate-pulse rounded bg-slate-100/90" />
          </div>
        </div>
      )}

      {visible && (
        <iframe
          src={`/api/referencia/${id}/miniatura?v=${versionVista}`}
          title={`Vista previa de ${titulo}`}
          tabIndex={-1}
          onLoad={() => setCargada(true)}
          className={`pointer-events-none absolute top-0 left-0 border-0 bg-white transition-opacity duration-200 ${
            cargada ? "opacity-100" : "opacity-0"
          }`}
          style={{
            width: `${ANCHO_MINIATURA}px`,
            height: `${Math.ceil(190 / Math.max(0.15, escala))}px`,
            transform: `scale(${escala})`,
            transformOrigin: "top left",
          }}
        />
      )}
    </div>
  );
}
