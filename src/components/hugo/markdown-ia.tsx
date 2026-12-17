"use client";

import { Streamdown, type StreamdownProps, type StreamdownTranslations } from "streamdown";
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

/** Renderiza Markdown de respuestas de IA con controles localizados al español. */
export function MarkdownIA({ translations, ...props }: StreamdownProps) {
  return (
    <Streamdown
      {...props}
      translations={translations ? { ...TRADUCCIONES_STREAMDOWN, ...translations } : TRADUCCIONES_STREAMDOWN}
    />
  );
}
