import {
  FileArchiveIcon,
  FileAudioIcon,
  FileCodeIcon,
  FileIcon,
  FileImageIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FileVideoIcon,
  PresentationIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type Tipo = { icono: LucideIcon; color: string; etiqueta: string };

const PDF: Tipo = { icono: FileTextIcon, color: "text-red-600", etiqueta: "PDF" };
const WORD: Tipo = { icono: FileTextIcon, color: "text-blue-600", etiqueta: "Word" };
const EXCEL: Tipo = { icono: FileSpreadsheetIcon, color: "text-emerald-600", etiqueta: "Hoja de cálculo" };
const PRESENTACION: Tipo = { icono: PresentationIcon, color: "text-orange-600", etiqueta: "Presentación" };
const IMAGEN: Tipo = { icono: FileImageIcon, color: "text-violet-600", etiqueta: "Imagen" };
const TEXTO: Tipo = { icono: FileTextIcon, color: "text-slate-500", etiqueta: "Texto" };
const CODIGO: Tipo = { icono: FileCodeIcon, color: "text-slate-500", etiqueta: "Datos" };
const COMPRIMIDO: Tipo = { icono: FileArchiveIcon, color: "text-amber-600", etiqueta: "Comprimido" };
const AUDIO: Tipo = { icono: FileAudioIcon, color: "text-pink-600", etiqueta: "Audio" };
const VIDEO: Tipo = { icono: FileVideoIcon, color: "text-pink-600", etiqueta: "Video" };
const OTRO: Tipo = { icono: FileIcon, color: "text-slate-400", etiqueta: "Archivo" };

const POR_EXTENSION: Record<string, Tipo> = {
  pdf: PDF,
  doc: WORD,
  docx: WORD,
  odt: WORD,
  rtf: WORD,
  xls: EXCEL,
  xlsx: EXCEL,
  ods: EXCEL,
  csv: EXCEL,
  ppt: PRESENTACION,
  pptx: PRESENTACION,
  odp: PRESENTACION,
  png: IMAGEN,
  jpg: IMAGEN,
  jpeg: IMAGEN,
  webp: IMAGEN,
  gif: IMAGEN,
  svg: IMAGEN,
  txt: TEXTO,
  md: TEXTO,
  json: CODIGO,
  xml: CODIGO,
  zip: COMPRIMIDO,
  rar: COMPRIMIDO,
  "7z": COMPRIMIDO,
  mp3: AUDIO,
  wav: AUDIO,
  mp4: VIDEO,
  mov: VIDEO,
};

/** Icono según la extensión del nombre del archivo. */
export function IconoDocumento({ nombre, className }: { nombre: string; className?: string }) {
  const extension = nombre.includes(".") ? nombre.split(".").pop()!.toLowerCase() : "";
  const { icono: Icono, color, etiqueta } = POR_EXTENSION[extension] ?? OTRO;
  return <Icono aria-label={etiqueta} className={cn("size-4 shrink-0", color, className)} />;
}
