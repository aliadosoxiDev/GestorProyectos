import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

export type MetadatosVerificados = {
  id: string;
  titulo: string;
  origenUrl: string;
  origenEntidadId: string | null;
  origenEtag: string | null;
  origenLastModified: string | null;
};

/**
 * Actualiza los metadatos de verificación de documentos que no cambiaron de
 * contenido, y marca como retirados de la fuente los que ya no aparecen en la página.
 */
export async function marcarDocumentosVerificados({
  vigentes,
  retirados,
  ahora,
}: {
  vigentes: MetadatosVerificados[];
  retirados: string[];
  ahora: Date;
}) {
  for (const item of vigentes) {
    await db
      .update(documentosBiblioteca)
      .set({
        titulo: item.titulo,
        origenUrl: item.origenUrl,
        origenEntidadId: item.origenEntidadId,
        origenEtag: item.origenEtag,
        origenLastModified: item.origenLastModified,
        verificadoEn: ahora,
        retiradoDeFuente: false,
      })
      .where(eq(documentosBiblioteca.id, item.id));
  }

  if (retirados.length > 0) {
    await db
      .update(documentosBiblioteca)
      .set({ retiradoDeFuente: true, verificadoEn: ahora })
      .where(inArray(documentosBiblioteca.id, retirados));
  }
}
