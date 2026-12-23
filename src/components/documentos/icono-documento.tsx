import Image from "next/image";
import {
  FileArchiveIcon,
  FileAudioIcon,
  FileCodeIcon,
  FileIcon,
  FileImageIcon,
  FileTextIcon,
  FileVideoIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** Logo oficial (SVG en `public/iconos-archivo/`) o icono de Lucide con color. */
type Tipo = { etiqueta: string } & ({ logo: string } | { icono: LucideIcon; color: string });

const PDF: Tipo = { logo: "/iconos-archivo/pdf.svg", etiqueta: "PDF" };
const WORD: Tipo = { logo: "/iconos-archivo/word.svg", etiqueta: "Word" };
const EXCEL: Tipo = { logo: "/iconos-archivo/excel.svg", etiqueta: "Hoja de cálculo" };
const PRESENTACION: Tipo = { logo: "/iconos-archivo/powerpoint.svg", etiqueta: "Presentación" };
const IMAGEN: Tipo = { icono: FileImageIcon, color: "text-violet-600 dark:text-violet-400", etiqueta: "Imagen" };
const TEXTO: Tipo = { icono: FileTextIcon, color: "text-slate-500 dark:text-slate-400", etiqueta: "Texto" };
const CODIGO: Tipo = { icono: FileCodeIcon, color: "text-slate-500 dark:text-slate-400", etiqueta: "Datos" };
const COMPRIMIDO: Tipo = { icono: FileArchiveIcon, color: "text-amber-600 dark:text-amber-400", etiqueta: "Comprimido" };
const AUDIO: Tipo = { icono: FileAudioIcon, color: "text-pink-600 dark:text-pink-400", etiqueta: "Audio" };
const VIDEO: Tipo = { icono: FileVideoIcon, color: "text-pink-600 dark:text-pink-400", etiqueta: "Video" };
const OTRO: Tipo = { icono: FileIcon, color: "text-slate-400 dark:text-slate-500", etiqueta: "Archivo" };

const POR_EXTENSION: Record<string, Tipo> = {
  pdf: PDF,
  doc: WORD,
  docx: WORD,
  odt: WORD,
  rtf: WORD,
  xls: EXCEL,
  xlsx: EXCEL,
  xlsm: EXCEL,
  xlsb: EXCEL,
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
  const tipo = POR_EXTENSION[extension] ?? OTRO;
  if ("logo" in tipo) {
    return (
      <Image
        src={tipo.logo}
        alt={tipo.etiqueta}
        width={16}
        height={16}
        className={cn("size-4 shrink-0", className)}
      />
    );
  }
  const { icono: Icono, color, etiqueta } = tipo;
  return <Icono aria-label={etiqueta} className={cn("size-4 shrink-0", color, className)} />;
}
