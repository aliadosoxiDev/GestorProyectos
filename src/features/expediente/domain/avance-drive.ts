import type { ArchivoOmitidoDrive } from "@/db/schema";
import type { DocumentoVisor } from "../types";

/** Un archivo por el que alguien del equipo tiene que hacer algo. */
export type PorAtender = { nombre: string; motivo: string };

const SIN_LEER = {
  sin_texto: "Es un PDF escaneado sin texto que Hugo pueda leer. Súbelo a Drive con el texto reconocido",
  no_legible: "Hugo todavía no lee este formato. Súbelo en PDF, Word, PowerPoint o Excel",
  danado: "El archivo no se pudo abrir. Revisa si está dañado o tiene clave",
} as const;

/** Motivos de una descarga fallida que el equipo entiende. Los demás traen la respuesta técnica de Google. */
const FALLOS_CLAROS = ["Pesa más de 50 MB", "El archivo es muy grande para exportarlo desde Google"];

const motivoDeFallo = (motivo: string) => FALLOS_CLAROS.find((claro) => motivo.includes(claro)) ?? "No se pudo copiar. Se volverá a intentar";

/**
 * Cómo va la carpeta de Drive en el expediente: cuántos archivos tiene y en qué
 * punto está cada uno. Copiado no es lo mismo que listo: a un archivo recién
 * copiado le falta la extracción del texto para que Hugo lo lea.
 */
export function avanceDrive(documentos: readonly DocumentoVisor[], omitidos: readonly ArchivoOmitidoDrive[]) {
  const porAtender: PorAtender[] = [];
  const sinImportancia: PorAtender[] = [];
  let listos = 0;
  let leyendo = 0;
  let imagenes = 0;
  let copiados = 0;
  let eliminados = 0;

  for (const d of documentos) {
    if (d.origen !== "drive") continue;
    if (d.eliminadoEnDrive) {
      eliminados++;
      porAtender.push({ nombre: d.nombre, motivo: "Ya no está en Drive. Decide en la lista si lo conservas" });
      continue;
    }
    copiados++;
    if (d.esReferencia || d.estadoTexto === "texto") listos++;
    else if (!d.estadoTexto) leyendo++;
    // Una foto sin texto es lo normal: no hay nada que corregir.
    else if (d.estadoTexto === "sin_texto" && d.mimeType.startsWith("image/")) imagenes++;
    else porAtender.push({ nombre: d.nombre, motivo: SIN_LEER[d.estadoTexto] });
  }
  for (const o of omitidos) (o.sinImportancia ? sinImportancia : porAtender).push({ nombre: o.ruta, motivo: o.fallo ? motivoDeFallo(o.motivo) : o.motivo });

  return { enDrive: copiados + omitidos.length, listos, leyendo, imagenes, eliminados, porAtender, sinImportancia };
}
