"use client";

import { CargaDocumento } from "@/components/ui/skeleton";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileWarning,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { RubberSegment } from "@/components/ui/rubber-segment";
import { conVersionVista } from "@/lib/version-vista";
import { MIME_CAPA } from "@/lib/capas-mapa";
import { esHojaDeCalculo } from "@/lib/hojas-calculo";
import { formatoTamano } from "@/lib/formato";
import type { DocumentoVisor, TextoVisorDocumento } from "../types";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { SelectorVersion } from "./selector-version";

const EXTENSIONES_IMAGEN = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
const EXTENSIONES_PREVISUALIZABLES = new Set(["pdf", "docx", "pptx", "csv", "txt", "md", "json"]);

function extensionDe(nombre: string) {
  const i = nombre.lastIndexOf(".");
  return i >= 0 ? nombre.slice(i + 1).toLowerCase() : "";
}

function esImagen(doc: DocumentoVisor) {
  return doc.mimeType.startsWith("image/") || EXTENSIONES_IMAGEN.has(extensionDe(doc.nombre));
}

function esPrevisualizable(doc: DocumentoVisor) {
  if (esImagen(doc)) return true;
  if (
    doc.mimeType === "application/pdf" ||
    doc.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    doc.mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
    esHojaDeCalculo(doc.mimeType, doc.nombre) ||
    doc.mimeType === MIME_CAPA ||
    doc.mimeType === "application/json" ||
    doc.mimeType.startsWith("text/")
  ) {
    return true;
  }
  return EXTENSIONES_PREVISUALIZABLES.has(extensionDe(doc.nombre));
}

/** Parámetro de las rutas del documento para abrir una versión que no es la actual. */
const conVersion = (url: string, versionId: string | undefined) => (versionId ? `${url}?version=${versionId}` : url);

type EstadoTextoCache =
  | { estado: "cargando" }
  | { estado: "error" }
  | { estado: "sesion_vencida" }
  | { estado: "listo"; datos: TextoVisorDocumento };

/**
 * Modal de vista previa para los documentos del expediente. Muestra el
 * archivo original (PDF nativo, imagen, o Word/Excel/CSV/texto en HTML) y
 * permite alternar al texto extraído que leen los agentes, navegar entre
 * documentos del expediente y descargar el original.
 */
export function VisorDocumentoModal({
  proyectoId,
  documentos,
  indice,
  onIndiceChange,
}: {
  proyectoId: string;
  documentos: DocumentoVisor[];
  indice: number | null;
  onIndiceChange: (indice: number | null) => void;
}) {
  const [modo, setModo] = useState<"original" | "texto">("original");
  /** Versión anterior que la persona eligió en el historial, del documento abierto. Null: la del documento. */
  const [elegida, setElegida] = useState<{ documentoId: string; versionId: string | null; numero: number } | null>(null);
  // Los textos se guardan por documento y versión.
  const [textos, setTextos] = useState<Record<string, EstadoTextoCache>>({});
  const textosRef = useRef(textos);

  useEffect(() => {
    textosRef.current = textos;
  }, [textos]);

  const abierto = indice !== null && indice >= 0 && indice < documentos.length;
  const doc = abierto ? documentos[indice] : null;
  const eleccion = doc && elegida?.documentoId === doc.id ? elegida : null;
  /** Versión que se muestra: la elegida en el historial, la fija del documento o (undefined) la actual. */
  const versionId = eleccion ? (eleccion.versionId ?? undefined) : doc?.versionId;
  const numero = eleccion?.numero ?? doc?.numero;
  const claveTexto = doc ? `${doc.id}:${versionId ?? "actual"}` : "";

  const cargarTexto = useCallback(
    async (documentoId: string, version: string | undefined, forzar = false) => {
      const clave = `${documentoId}:${version ?? "actual"}`;
      const actual = textosRef.current[clave];
      if (!forzar && actual && actual.estado !== "error" && actual.estado !== "sesion_vencida") return;
      setTextos((prev) => ({ ...prev, [clave]: { estado: "cargando" } }));
      try {
        const res = await fetch(conVersion(`/api/proyectos/${proyectoId}/documentos/${documentoId}/texto`, version));
        if (res.status === 401 || (res.redirected && new URL(res.url).pathname.startsWith("/login"))) {
          setTextos((prev) => ({ ...prev, [clave]: { estado: "sesion_vencida" } }));
          return;
        }
        if (!res.ok) throw new Error("Error al leer el texto");
        const contentType = res.headers.get("content-type") ?? "";
        if (!contentType.includes("application/json")) {
          throw new Error("Respuesta inesperada al leer el texto");
        }
        const datos = (await res.json()) as TextoVisorDocumento;
        setTextos((prev) => ({ ...prev, [clave]: { estado: "listo", datos } }));
      } catch {
        setTextos((prev) => ({ ...prev, [clave]: { estado: "error" } }));
      }
    },
    [proyectoId],
  );

  const irA = useCallback(
    (nuevo: number) => {
      if (nuevo < 0 || nuevo >= documentos.length) return;
      onIndiceChange(nuevo);
      setElegida(null);
      if (modo === "texto") {
        void cargarTexto(documentos[nuevo].id, documentos[nuevo].versionId);
      }
    },
    [cargarTexto, documentos, modo, onIndiceChange],
  );

  function elegirVersion(version: string | null, numeroElegido: number) {
    if (!doc) return;
    // Null en el historial es la actual, que en un documento con versión fija hay que pedir explícitamente.
    const pedida = version ?? undefined;
    setElegida({ documentoId: doc.id, versionId: version, numero: numeroElegido });
    if (modo === "texto") void cargarTexto(doc.id, pedida);
  }

  useEffect(() => {
    if (!abierto || indice === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft" && indice > 0) {
        e.preventDefault();
        irA(indice - 1);
      } else if (e.key === "ArrowRight" && indice < documentos.length - 1) {
        e.preventDefault();
        irA(indice + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [abierto, documentos.length, indice, irA]);

  function cambiarModo(nuevo: "original" | "texto") {
    setModo(nuevo);
    if (nuevo === "texto" && doc) {
      void cargarTexto(doc.id, versionId);
    }
  }

  function manejarApertura(nextOpen: boolean) {
    if (!nextOpen) {
      onIndiceChange(null);
      setModo("original");
      setElegida(null);
    }
  }

  const vistaUrl = doc
    ? conVersionVista(conVersion(`/api/proyectos/${proyectoId}/documentos/${doc.id}/vista`, versionId), numero ?? 1)
    : "";
  const descargaUrl = doc ? conVersion(`/api/proyectos/${proyectoId}/documentos/${doc.id}`, versionId) : "";
  const puedePrevisualizar = doc ? esPrevisualizable(doc) : false;

  return (
    <Dialog open={abierto} onOpenChange={manejarApertura}>
      <DialogContent
        showCloseButton={false}
        className="h-[calc(100svh-2rem)] max-w-6xl bg-white sm:h-[90svh] dark:bg-[#121824]"
      >
        {doc && (
          <>
            <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 px-4 py-3 dark:border-white/10">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 dark:bg-white/10">
                  <IconoDocumento nombre={doc.nombre} />
                </span>
                <div className="min-w-0 flex-1">
                  <DialogTitle className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100" title={doc.nombre}>
                    {doc.nombre}
                  </DialogTitle>
                  <DialogDescription className="flex flex-wrap items-center gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
                    {numero !== undefined && (numero > 1 || versionId) ? (
                      <SelectorVersion
                        key={doc.id}
                        proyectoId={proyectoId}
                        documentoId={doc.id}
                        numero={numero}
                        onElegir={elegirVersion}
                      />
                    ) : null}
                    {!eleccion && <span>{formatoTamano(doc.tamanoBytes)}</span>}
                    {documentos.length > 1 && indice !== null && (
                      <span className="tabular-nums">
                        {indice + 1} de {documentos.length}
                      </span>
                    )}
                    {doc.esReferencia && (
                      <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                        <BookOpen size={11} className="shrink-0" />
                        Biblioteca de referencia
                      </span>
                    )}
                  </DialogDescription>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {documentos.length > 1 && indice !== null && (
                  <div className="mr-1 flex items-center gap-0.5 rounded-full border border-border bg-slate-50 p-0.5 dark:bg-white/5">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Documento anterior"
                      title="Documento anterior"
                      disabled={indice <= 0}
                      onClick={() => irA(indice - 1)}
                    >
                      <ChevronLeft />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Documento siguiente"
                      title="Documento siguiente"
                      disabled={indice >= documentos.length - 1}
                      onClick={() => irA(indice + 1)}
                    >
                      <ChevronRight />
                    </Button>
                  </div>
                )}

                <RubberSegment
                  aria-label="Modo de visualización del documento"
                  size="sm"
                  items={[
                    { value: "original" as const, label: "Original" },
                    { value: "texto" as const, label: "Texto" },
                  ]}
                  value={modo}
                  onChange={cambiarModo}
                />

                {modo === "original" && puedePrevisualizar && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title="Abrir en una pestaña nueva"
                    aria-label="Abrir en una pestaña nueva"
                    render={<a href={vistaUrl} target="_blank" rel="noopener noreferrer" />}
                    nativeButton={false}
                  >
                    <ExternalLink />
                  </Button>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  title={`Descargar ${doc.nombre}`}
                  render={<a href={descargaUrl} />}
                  nativeButton={false}
                >
                  <Download />
                  <span className="hidden sm:inline">Descargar</span>
                </Button>

                <DialogClose
                  render={
                    <Button variant="ghost" size="icon-sm" aria-label="Cerrar visor" title="Cerrar">
                      <XIcon />
                    </Button>
                  }
                />
              </div>
            </header>

            <div className="relative min-h-0 flex-1 bg-slate-100 dark:bg-[#0b0f17]">
              {modo === "original" ? (
                <VistaOriginal
                  key={claveTexto}
                  doc={doc}
                  vistaUrl={vistaUrl}
                  descargaUrl={descargaUrl}
                  puedePrevisualizar={puedePrevisualizar}
                />
              ) : (
                <VistaTexto
                  estado={textos[claveTexto] ?? { estado: "cargando" }}
                  onReintentar={() => cargarTexto(doc.id, versionId, true)}
                />
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function VistaOriginal({
  doc,
  vistaUrl,
  descargaUrl,
  puedePrevisualizar,
}: {
  doc: DocumentoVisor;
  vistaUrl: string;
  descargaUrl: string;
  puedePrevisualizar: boolean;
}) {
  const [cargando, setCargando] = useState(true);
  const [errorImagen, setErrorImagen] = useState(false);

  if (!puedePrevisualizar) {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="max-w-sm space-y-3 rounded-2xl border border-border bg-white p-6 shadow-sm dark:bg-[#121824]">
          <FileWarning className="mx-auto size-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
            Este formato no se puede previsualizar aquí.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Descarga el archivo para abrirlo en tu equipo.</p>
          <Button size="sm" render={<a href={descargaUrl} />} nativeButton={false}>
            <Download />
            Descargar archivo
          </Button>
        </div>
      </div>
    );
  }

  if (esImagen(doc)) {
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-auto p-6">
        {cargando && !errorImagen && <CargaDocumento imagen etiqueta="Cargando imagen" />}
        {errorImagen ? (
          <div className="space-y-3 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">No se pudo cargar la imagen.</p>
            <Button variant="outline" size="sm" render={<a href={descargaUrl} />} nativeButton={false}>
              <Download />
              Descargar
            </Button>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal por documento privado.
          <img
            src={vistaUrl}
            alt={doc.nombre}
            onLoad={() => setCargando(false)}
            onError={() => {
              setCargando(false);
              setErrorImagen(true);
            }}
            className={`max-h-full max-w-full rounded-lg object-contain shadow-md transition-opacity ${
              cargando ? "opacity-0" : "opacity-100"
            }`}
          />
        )}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-white">
      {cargando && <CargaDocumento />}
      <iframe
        src={vistaUrl}
        title={`Vista de ${doc.nombre}`}
        onLoad={() => setCargando(false)}
        className="h-full w-full border-0 bg-white"
      />
    </div>
  );
}

function VistaTexto({ estado, onReintentar }: { estado: EstadoTextoCache; onReintentar: () => void }) {
  if (estado.estado === "cargando") {
    return <CargaDocumento etiqueta="Extrayendo texto…" />;
  }

  if (estado.estado === "sesion_vencida") {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Tu sesión venció. Inicia sesión de nuevo para ver el texto extraído.
          </p>
          <Button variant="outline" size="sm" render={<a href="/login" />} nativeButton={false}>
            Iniciar sesión
          </Button>
        </div>
      </div>
    );
  }

  if (estado.estado === "error") {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">No se pudo cargar el texto extraído.</p>
          <Button variant="outline" size="sm" onClick={onReintentar}>
            Intentar de nuevo
          </Button>
        </div>
      </div>
    );
  }

  const { datos } = estado;
  if (datos.estado === "sin_texto") {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <p className="max-w-md text-sm text-slate-600 dark:text-slate-300">
          Este archivo es una imagen o un PDF escaneado sin capa de texto. Míralo en la pestaña Original.
        </p>
      </div>
    );
  }

  if (datos.estado === "no_legible" || datos.estado === "danado" || !datos.texto) {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <p className="max-w-md text-sm text-slate-600 dark:text-slate-300">
          No se pudo extraer texto de este archivo. Míralo en la pestaña Original o descárgalo.
        </p>
      </div>
    );
  }

  return (
    <div className="scroll-sutil h-full overflow-y-auto bg-white px-6 py-5 dark:bg-[#0d111a]">
      <div className="mx-auto max-w-4xl space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500 dark:text-slate-400">
          <span>Texto extraído, el que leen los agentes</span>
          {datos.paginas > 0 && (
            <span className="border-l border-border pl-3 tabular-nums">
              {datos.paginas} {datos.paginas === 1 ? "página" : "páginas"}
            </span>
          )}
        </div>
        <pre className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-slate-50/70 p-4 font-sans text-[13px] leading-relaxed text-slate-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200">
          {datos.texto}
        </pre>
      </div>
    </div>
  );
}
