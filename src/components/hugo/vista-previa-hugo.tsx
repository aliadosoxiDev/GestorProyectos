"use client";

import { Download, ExternalLink, XIcon } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { Button } from "@/components/ui/button";
import { CargaDocumento } from "@/components/ui/skeleton";
import { conVersionVista } from "@/lib/version-vista";
import { CARPETA_ARCHIVO_HUGO, NOMBRE_ARCHIVO_HUGO } from "@/lib/nombre-archivo-hugo";

/** Documento generado por Hugo listo para previsualizar o descargar. */
export type ArchivoVistaPrevia = {
  /** Ruta de descarga, p. ej. `/api/documentos-hugo/personal/<uuid>-informe.pdf`. */
  urlDescarga: string;
  /** Ruta de vista previa en línea (`?vista=1`). */
  urlVista: string;
  /** Nombre legible sin el UUID inicial. */
  nombre: string;
  /** Formato del archivo. */
  formato: "pdf" | "docx";
};

const RUTA_HUGO = String.raw`api\/documentos-hugo\/(${CARPETA_ARCHIVO_HUGO})\/(${NOMBRE_ARCHIVO_HUGO})`;
const PATRON_URL_HUGO = new RegExp(String.raw`(?:^|\/)${RUTA_HUGO}(?=[?#]|$)`, "i");
const PATRON_ENLACES_HUGO = new RegExp(String.raw`\/${RUTA_HUGO}`, "gi");

function construirArchivo(carpeta: string, archivo: string): ArchivoVistaPrevia {
  const formato = archivo.toLowerCase().endsWith(".docx") ? "docx" : "pdf";
  const urlDescarga = `/api/documentos-hugo/${carpeta}/${archivo}`;
  return {
    urlDescarga,
    urlVista: `${urlDescarga}?vista=1`,
    nombre: archivo.slice(37),
    formato,
  };
}

/** Reconoce un enlace a un documento generado por Hugo (`/api/documentos-hugo/...`). */
export function archivoDesdeUrlHugo(href: string | undefined): ArchivoVistaPrevia | null {
  if (!href) return null;
  const coincidencia = href.match(PATRON_URL_HUGO);
  if (!coincidencia) return null;
  const [, carpeta, archivo] = coincidencia;
  if (!carpeta || !archivo) return null;
  return construirArchivo(carpeta, archivo);
}

/** Lista los documentos de Hugo mencionados en un texto Markdown, sin repetir. */
export function archivosHugoEnTexto(texto: string): ArchivoVistaPrevia[] {
  const vistos = new Set<string>();
  const lista: ArchivoVistaPrevia[] = [];
  for (const coincidencia of texto.matchAll(PATRON_ENLACES_HUGO)) {
    const [, carpeta, archivo] = coincidencia;
    if (!carpeta || !archivo) continue;
    const item = construirArchivo(carpeta, archivo);
    if (vistos.has(item.urlDescarga)) continue;
    vistos.add(item.urlDescarga);
    lista.push(item);
  }
  return lista;
}

/**
 * El archivo principal de un mensaje de Hugo para abrir en vista previa.
 * Si Hugo generó el mismo documento en PDF y Word en el mismo turno, prefiere
 * el PDF porque conserva la diagramación exacta del membrete.
 */
export function ultimoArchivoHugo(texto: string): ArchivoVistaPrevia | null {
  const lista = archivosHugoEnTexto(texto);
  if (lista.length === 0) return null;
  const ultimo = lista.at(-1)!;
  if (ultimo.formato === "docx" && lista.length >= 2) {
    const anterior = lista.at(-2)!;
    const baseUltimo = ultimo.urlDescarga.replace(/\.docx$/i, "");
    const baseAnterior = anterior.urlDescarga.replace(/\.pdf$/i, "");
    if (anterior.formato === "pdf" && baseUltimo === baseAnterior) {
      return anterior;
    }
  }
  return ultimo;
}

type ValorVistaPreviaHugo = {
  /** Solo activo cuando Hugo está en pantalla completa. */
  habilitado: boolean;
  /** Archivo actualmente abierto en el panel derecho, o null si está cerrado. */
  abierto: ArchivoVistaPrevia | null;
  abrir: (archivo: ArchivoVistaPrevia) => void;
  cerrar: () => void;
};

const ContextoVistaPreviaHugo = createContext<ValorVistaPreviaHugo | null>(null);

/** Acceso al panel lateral de vista previa de Hugo (null fuera del panel de Hugo). */
export function useVistaPreviaHugo() {
  return useContext(ContextoVistaPreviaHugo);
}

/**
 * Abre o actualiza automáticamente el panel derecho cuando llega un archivo
 * nuevo de Hugo en el turno activo (solo en pantalla completa). No abre
 * archivos que ya estaban en conversaciones cargadas del historial.
 */
export function useAutoVistaPreviaHugo(claveConversacion: string, ultimoTextoAsistente: string | null, activo = true) {
  const vistaPrevia = useVistaPreviaHugo();
  const habilitado = vistaPrevia?.habilitado ?? false;
  const abrir = vistaPrevia?.abrir;
  const archivoActual = useMemo(
    () => (ultimoTextoAsistente ? ultimoArchivoHugo(ultimoTextoAsistente) : null),
    [ultimoTextoAsistente],
  );
  const ultimoVistoRef = useRef<{ clave: string; url: string | null }>({
    clave: claveConversacion,
    url: archivoActual?.urlDescarga ?? null,
  });

  useEffect(() => {
    const url = archivoActual?.urlDescarga ?? null;
    if (ultimoVistoRef.current.clave !== claveConversacion) {
      ultimoVistoRef.current = { clave: claveConversacion, url };
      return;
    }
    if (!archivoActual || url === ultimoVistoRef.current.url) return;
    ultimoVistoRef.current.url = url;
    if (activo && habilitado && abrir) {
      abrir(archivoActual);
    }
  }, [claveConversacion, archivoActual, activo, habilitado, abrir]);
}

/**
 * Divide el espacio de Hugo en pantalla completa: conversación a la izquierda
 * y vista previa del documento a la derecha, al estilo de los artefactos de
 * Claude. Fuera de pantalla completa solo renderiza el contenido normal.
 */
export function ProveedorVistaPreviaHugo({
  pantallaCompleta,
  claveContexto = "",
  children,
}: {
  pantallaCompleta: boolean;
  /** Al cambiar (otra conversación, historial o etapa), cierra la vista previa anterior. */
  claveContexto?: string;
  children: ReactNode;
}) {
  const [seleccion, setSeleccion] = useState<{ clave: string; archivo: ArchivoVistaPrevia } | null>(null);
  const abierto = pantallaCompleta && seleccion && seleccion.clave === claveContexto ? seleccion.archivo : null;

  const abrir = useCallback(
    (archivo: ArchivoVistaPrevia) => {
      setSeleccion({ clave: claveContexto, archivo });
    },
    [claveContexto],
  );

  const cerrar = useCallback(() => {
    setSeleccion(null);
  }, []);

  useEffect(() => {
    if (!abierto) return;
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (
        document.querySelector(
          '.prompt-bar__menu, [data-streamdown="table-fullscreen"], [data-streamdown="mermaid-fullscreen"]',
        )
      ) {
        return;
      }
      cerrar();
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, [abierto, cerrar]);

  const valor = useMemo<ValorVistaPreviaHugo>(
    () => ({ habilitado: pantallaCompleta, abierto, abrir, cerrar }),
    [pantallaCompleta, abierto, abrir, cerrar],
  );

  return (
    <ContextoVistaPreviaHugo.Provider value={valor}>
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
        {abierto && <PanelVistaPrevia archivo={abierto} onCerrar={cerrar} />}
      </div>
    </ContextoVistaPreviaHugo.Provider>
  );
}

function PanelVistaPrevia({ archivo, onCerrar }: { archivo: ArchivoVistaPrevia; onCerrar: () => void }) {
  const urlVistaActual = archivo.formato === "docx" ? conVersionVista(archivo.urlVista) : archivo.urlVista;
  return (
    <aside
      data-vista-previa-hugo=""
      aria-label={`Vista previa de ${archivo.nombre}`}
      className="absolute inset-0 z-20 flex min-h-0 flex-col bg-slate-50 md:static md:w-1/2 md:max-w-3xl md:min-w-[380px] md:shrink-0 md:border-l md:border-slate-200 dark:bg-[#11131a] dark:md:border-white/10"
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 dark:border-white/10 dark:bg-[#141720]">
        <div className="flex min-w-0 items-center gap-2">
          <IconoDocumento nombre={archivo.nombre} className="size-4" />
          <span className="truncate text-xs font-medium text-slate-900 dark:text-slate-100" title={archivo.nombre}>
            {archivo.nombre}
          </span>
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 uppercase dark:bg-white/10 dark:text-slate-300">
            {archivo.formato === "pdf" ? "PDF" : "Word"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="outline" size="xs" render={<a href={archivo.urlDescarga} />} nativeButton={false}>
            <Download />
            Descargar
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            render={<a href={urlVistaActual} target="_blank" rel="noopener noreferrer" />}
            nativeButton={false}
            aria-label="Abrir en nueva pestaña"
            title="Abrir en nueva pestaña"
          >
            <ExternalLink />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            onClick={onCerrar}
            aria-label="Cerrar vista previa"
            title="Cerrar vista previa"
          >
            <XIcon />
          </Button>
        </div>
      </div>

      <VisorIframe key={urlVistaActual} archivo={archivo} urlVista={urlVistaActual} />
    </aside>
  );
}

function VisorIframe({ archivo, urlVista }: { archivo: ArchivoVistaPrevia; urlVista: string }) {
  const [cargando, setCargando] = useState(true);
  const fondo = archivo.formato === "docx" ? "bg-[#e9edf3]" : "bg-white";
  return (
    <div className={`relative min-h-0 flex-1 ${fondo}`}>
      {cargando && <CargaDocumento etiqueta={`Cargando ${archivo.nombre}`} />}
      <iframe
        src={urlVista}
        title={`Vista previa de ${archivo.nombre}`}
        onLoad={() => setCargando(false)}
        className={`h-full w-full border-0 ${fondo}`}
      />
    </div>
  );
}
