import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones, type DatosDocumento } from "@/db/schema";

/**
 * Deja como vigente el PDF que se volvió a armar después de una edición en su
 * sitio o de un cambio en los datos que muestra, con esos datos. Solo si la formulación sigue en revisión, la edición sigue existiendo
 * y el PDF es más nuevo que el que tiene. Devuelve si lo guardó y qué PDF
 * sobra en el bucket: el que reemplazó, o el que se subió si no se guardó
 * (salvo que sea el vigente, como en un reintento).
 */
export async function guardarPdfRearmado({
  formulacionId,
  edicion,
  pdfPath,
  datos,
}: {
  formulacionId: string;
  edicion: number;
  pdfPath: string;
  /** Con qué modelo y presupuesto se armó. */
  datos: DatosDocumento;
}): Promise<{ guardado: boolean; sobra: string | null }> {
  return db.transaction(async (tx) => {
    const [fila] = await tx
      .select({
        estado: formulaciones.estado,
        pdfPath: formulaciones.pdfPath,
        pdfDeEdicion: formulaciones.pdfDeEdicion,
        edicionesDocumento: formulaciones.edicionesDocumento,
      })
      .from(formulaciones)
      .where(eq(formulaciones.id, formulacionId))
      .for("update");
    if (!fila) return { guardado: false, sobra: pdfPath };

    const aplica = fila.estado === "esperando_revision" && fila.pdfDeEdicion < edicion && edicion <= fila.edicionesDocumento;
    if (!aplica) return { guardado: false, sobra: fila.pdfPath === pdfPath ? null : pdfPath };

    await tx.update(formulaciones).set({ pdfPath, pdfDeEdicion: edicion, datos, errorPdf: null }).where(eq(formulaciones.id, formulacionId));
    return { guardado: true, sobra: fila.pdfPath && fila.pdfPath !== pdfPath ? fila.pdfPath : null };
  });
}
