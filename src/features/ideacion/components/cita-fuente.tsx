"use client";

import { createContext, useContext, useMemo } from "react";
import { BookOpen, ExternalLink, FileText, Globe, Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { DocumentoVisor } from "@/features/expediente/types";
import { cn } from "@/lib/utils";
import {
  quitarCitas,
  resolverFuenteSuelta,
  segmentosConCitas,
  type FuenteResuelta,
  type ReferenciaCitable,
} from "../domain/citas";

type ContextoCitas = {
  fuentes: FuenteResuelta[];
  documentos: DocumentoVisor[];
  biblioteca: ReferenciaCitable[];
  onAbrirFuente: (fuente: FuenteResuelta) => void;
};

const ContextoCitasIdea = createContext<ContextoCitas>({
  fuentes: [],
  documentos: [],
  biblioteca: [],
  onAbrirFuente: () => {},
});

export function ProveedorCitasIdea({
  fuentes,
  documentos = [],
  biblioteca = [],
  onAbrirFuente,
  children,
}: ContextoCitas & { children: React.ReactNode }) {
  const valor = useMemo(
    () => ({ fuentes, documentos, biblioteca, onAbrirFuente }),
    [fuentes, documentos, biblioteca, onAbrirFuente],
  );
  return (
    <ContextoCitasIdea.Provider value={valor}>
      <TooltipProvider delay={140}>{children}</TooltipProvider>
    </ContextoCitasIdea.Provider>
  );
}

export function useCitasIdea() {
  return useContext(ContextoCitasIdea);
}

const CLASE_PASTILLA =
  "inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1 rounded-full border border-blue-200/90 bg-blue-50/90 px-1.5 py-px align-baseline text-[11px] leading-tight font-medium text-blue-700 no-underline transition-colors hover:border-blue-300 hover:bg-blue-100/90 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:outline-none dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:border-blue-400/45 dark:hover:bg-blue-500/25";

function IconoDestino({ tipo, size = 10 }: { tipo: FuenteResuelta["destino"]["tipo"]; size?: number }) {
  switch (tipo) {
    case "web":
      return <Globe size={size} className="shrink-0" />;
    case "expediente":
      return <FileText size={size} className="shrink-0" />;
    case "biblioteca":
      return <BookOpen size={size} className="shrink-0" />;
    case "evidencia":
      return <Info size={size} className="shrink-0" />;
  }
}

function descripcionTipoFuente(fuente: FuenteResuelta): string {
  const prefijo = fuente.fueraDeLista ? "Fuente" : `Fuente ${fuente.numero}`;
  switch (fuente.destino.tipo) {
    case "web":
      return `${prefijo}, página web`;
    case "expediente":
      return `${prefijo}, documento del expediente`;
    case "biblioteca":
      return `${prefijo}, biblioteca de referencia`;
    case "evidencia":
      return prefijo;
  }
}

function accionDestino(fuente: FuenteResuelta): string {
  switch (fuente.destino.tipo) {
    case "web":
      return `Clic para abrir ${fuente.destino.dominio}`;
    case "expediente":
      return "Clic para abrir en el visor del expediente";
    case "biblioteca":
      return "Clic para abrir en la biblioteca";
    case "evidencia":
      return "Clic para ver en la pestaña Evidencia";
  }
}

/**
 * Pastilla interactiva que identifica la fuente de un dato: al pasar el cursor
 * muestra de dónde sale y qué aporta, y al hacer clic abre directo el original.
 */
export function PastillaFuente({
  fuente,
  lugar,
  className,
}: {
  fuente: FuenteResuelta;
  /** Dónde está el dato en la fuente: «p. 74, Tabla 71». */
  lugar?: string;
  className?: string;
}) {
  const { onAbrirFuente } = useCitasIdea();
  const { destino } = fuente;

  const contenido = (
    <>
      <IconoDestino tipo={destino.tipo} size={10} />
      {!fuente.fueraDeLista && <span className="font-semibold tabular-nums">{fuente.numero}</span>}
      <span className="max-w-[9.5rem] truncate">{fuente.etiqueta}</span>
    </>
  );

  const etiquetaAria = `${descripcionTipoFuente(fuente)}: ${fuente.titulo}. ${accionDestino(fuente)}`;

  const disparador =
    destino.tipo === "web" || destino.tipo === "biblioteca" ? (
      <a
        href={destino.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={etiquetaAria}
        onClick={(e) => e.stopPropagation()}
        className={cn(CLASE_PASTILLA, className)}
      />
    ) : (
      <button
        type="button"
        aria-label={etiquetaAria}
        onClick={(e) => {
          e.stopPropagation();
          onAbrirFuente(fuente);
        }}
        className={cn(CLASE_PASTILLA, className)}
      />
    );

  const detalleArchivo =
    destino.tipo === "web"
      ? destino.dominio
      : destino.tipo === "expediente" || destino.tipo === "biblioteca"
        ? destino.nombreArchivo
        : fuente.documento;

  return (
    <Tooltip>
      <TooltipTrigger render={disparador}>{contenido}</TooltipTrigger>
      <TooltipContent
        side="top"
        align="center"
        className="w-72 max-w-[calc(100vw-2rem)] flex-col items-stretch gap-1.5 rounded-xl px-3 py-2.5 text-left shadow-lg"
      >
        <div className="flex items-center justify-between gap-2 text-[10px] font-medium opacity-75">
          <span className="inline-flex items-center gap-1">
            <IconoDestino tipo={destino.tipo} size={11} />
            <span>{descripcionTipoFuente(fuente)}</span>
          </span>
        </div>

        <p className="text-xs leading-snug font-semibold">{fuente.titulo}</p>

        {lugar && <p className="text-[11px] font-medium opacity-90">Dónde está: {lugar}</p>}

        {detalleArchivo && detalleArchivo !== fuente.titulo && (
          <p className="truncate text-[11px] opacity-75">{detalleArchivo}</p>
        )}

        {fuente.aporta && <p className="line-clamp-4 text-[11px] leading-relaxed opacity-90">{fuente.aporta}</p>}

        <p className="flex items-center gap-1 pt-0.5 text-[10px] font-medium opacity-80">
          <ExternalLink size={10} className="shrink-0" />
          <span>{accionDestino(fuente)}</span>
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Renderiza un texto del perfil convirtiendo cada dato con fuente en texto más
 * su pastilla interactiva hacia la fuente original.
 */
export function TextoConCitas({ texto }: { texto: string }) {
  const { fuentes } = useCitasIdea();
  const segmentos = useMemo(() => segmentosConCitas(texto, fuentes), [texto, fuentes]);

  if (fuentes.length === 0) return <>{quitarCitas(texto)}</>;

  const porNumero = new Map(fuentes.map((f) => [f.numero, f]));

  return (
    <>
      {segmentos.map((seg, i) => {
        if (seg.tipo === "texto") return <span key={i}>{seg.texto}</span>;
        const items = seg.numeros.map((n) => porNumero.get(n)).filter((f): f is FuenteResuelta => Boolean(f));
        if (items.length === 0) return null;
        return (
          <span key={i} className="ml-1 inline-flex max-w-full flex-wrap items-center gap-1 align-baseline">
            {items.map((f) => (
              <PastillaFuente key={f.numero} fuente={f} lugar={seg.lugares?.[f.numero]} />
            ))}
          </span>
        );
      })}
    </>
  );
}

/**
 * Pastillas clicables para un campo de fuente libre (como `poblacion.fuente`
 * o `costoEstimado.base`). Si no resuelve a ninguna fuente clicable, devuelve null.
 */
export function PastillasDeFuenteLibre({
  texto,
  className,
}: {
  texto: string | null | undefined;
  className?: string;
}) {
  const { fuentes, documentos, biblioteca } = useCitasIdea();

  const resueltas = useMemo(
    () => resolverFuenteSuelta(texto, fuentes, documentos, biblioteca),
    [texto, fuentes, documentos, biblioteca],
  );

  if (resueltas.length === 0) return null;

  return (
    <span className={cn("inline-flex max-w-full flex-wrap items-center gap-1", className)}>
      {resueltas.map((f) => (
        <PastillaFuente key={`${f.numero}-${f.etiqueta}`} fuente={f} />
      ))}
    </span>
  );
}
