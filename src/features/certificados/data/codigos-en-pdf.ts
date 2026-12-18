import "server-only";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { textosDocumento } from "@/db/schema";

/** Solo se leen las versiones del inventario de la planificación, por lotes. */
export async function codigosEnPdf(documentos: readonly { nombre: string; numero: number; versionId: string; mimeType: string }[]) {
  const pdf = documentos.filter(d => d.mimeType === "application/pdf" || /\.pdf$/i.test(d.nombre));
  const resultado = [];
  for (let i = 0; i < pdf.length; i += 20) {
    const lote = pdf.slice(i, i + 20);
    const textos = await db.select({ id: textosDocumento.versionId, texto: textosDocumento.texto }).from(textosDocumento)
      .where(inArray(textosDocumento.versionId, lote.map(d => d.versionId)));
    for (const { nombre, numero, versionId } of lote) {
      const texto = textos.find(t => t.id === versionId)?.texto ?? "";
      resultado.push({ nombre, numero, versionId, legible: !!texto.trim(), codigos: [...new Set(texto.match(/(?<!\d)\d{12}(?!\d)/g) ?? [])] });
    }
  }
  return resultado;
}
