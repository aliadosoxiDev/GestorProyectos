"use client";

import type { ComponentProps } from "react";
import { defaultComponents, Streamdown, type StreamdownProps, type StreamdownTranslations } from "streamdown";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { cn } from "@/lib/utils";
import { archivoDesdeUrlHugo, useVistaPreviaHugo } from "./vista-previa-hugo";
import "./markdown-ia.css";

/** Etiquetas en español para los controles de tablas, código y diagramas de Streamdown. */
const TRADUCCIONES_STREAMDOWN: Partial<StreamdownTranslations> = {
  close: "Cerrar",
  copied: "Copiado",
  copyCode: "Copiar código",
  copyLink: "Copiar enlace",
  copyTable: "Copiar tabla",
  copyTableAsCsv: "Copiar tabla como CSV",
  copyTableAsMarkdown: "Copiar tabla como Markdown",
  copyTableAsTsv: "Copiar tabla como TSV",
  downloadDiagram: "Descargar diagrama",
  downloadDiagramAsMmd: "Descargar diagrama como MMD",
  downloadDiagramAsPng: "Descargar diagrama como PNG",
  downloadDiagramAsSvg: "Descargar diagrama como SVG",
  downloadFile: "Descargar archivo",
  downloadImage: "Descargar imagen",
  downloadTable: "Descargar tabla",
  downloadTableAsCsv: "Descargar tabla como CSV",
  downloadTableAsMarkdown: "Descargar tabla como Markdown",
  errorMermaid: "No se pudo dibujar el diagrama Mermaid",
  exitFullscreen: "Salir de pantalla completa",
  externalLinkWarning: "Vas a abrir un sitio web externo.",
  imageNotAvailable: "Imagen no disponible",
  mermaidAriaLabel: "Diagrama Mermaid",
  openExternalLink: "¿Abrir enlace externo?",
  openLink: "Abrir enlace",
  resetView: "Restablecer vista",
  viewFullscreen: "Ver en pantalla completa",
  zoomIn: "Acercar",
  zoomOut: "Alejar",
};

const EnlacePorDefecto = defaultComponents.a;

function EnlaceMarkdown(props: ComponentProps<NonNullable<typeof EnlacePorDefecto>>) {
  const vistaPrevia = useVistaPreviaHugo();
  const archivo = archivoDesdeUrlHugo(typeof props.href === "string" ? props.href : undefined);

  if (archivo && vistaPrevia?.habilitado) {
    const activo = vistaPrevia.abierto?.urlDescarga === archivo.urlDescarga;
    return (
      <button
        type="button"
        onClick={() => vistaPrevia.abrir(archivo)}
        aria-pressed={activo}
        className={cn(
          "my-1 inline-flex max-w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs no-underline transition-colors",
          activo
            ? "border-blue-300 bg-blue-50/70 ring-1 ring-blue-200/70 dark:border-blue-400/40 dark:bg-blue-500/10 dark:ring-blue-400/20"
            : "border-slate-200 bg-slate-50/80 hover:border-slate-300 hover:bg-slate-100/80 dark:border-white/10 dark:bg-white/5 dark:hover:border-white/20 dark:hover:bg-white/10",
        )}
      >
        <IconoDocumento nombre={archivo.nombre} className="size-4" />
        <span className="min-w-0 flex-1 truncate font-medium text-slate-900 dark:text-slate-100">{archivo.nombre}</span>
        <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
          {activo ? "Abierto" : "Vista previa"}
        </span>
      </button>
    );
  }

  if (!EnlacePorDefecto) return <a {...props} />;
  return <EnlacePorDefecto {...props} />;
}

/** Los enlaces a documentos de Hugo se abren en la vista previa. Un `a` propio de quien llama tiene prioridad. */
const COMPONENTES: StreamdownProps["components"] = { a: EnlaceMarkdown };

/** Renderiza Markdown de respuestas de IA con controles localizados al español. */
export function MarkdownIA({ translations, components, ...props }: StreamdownProps) {
  return (
    <Streamdown
      {...props}
      components={components ? { ...COMPONENTES, ...components } : COMPONENTES}
      translations={translations ? { ...TRADUCCIONES_STREAMDOWN, ...translations } : TRADUCCIONES_STREAMDOWN}
    />
  );
}
