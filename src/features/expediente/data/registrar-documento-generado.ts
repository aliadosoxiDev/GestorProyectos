import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { documentos } from "@/db/schema";
import { agregarDocumento } from "./crear-documento";
import { agregarVersion, type Transaccion } from "./crear-version-documento";

export type ArchivoGenerado = { nombre: string; storagePath: string; mimeType: string; tamanoBytes: number };

/**
 * Deja en el expediente un archivo que armó Hugo, dentro de la transacción de
 * quien lo pide: si el documento de una corrida anterior sigue ahí, el nuevo
 * queda como su versión siguiente y la anterior se conserva, como al
 * reemplazar un documento a mano. Si alguien lo quitó, crea uno nuevo.
 *
 * Va sin huella a propósito: rehacer un documento crea siempre una versión,
 * aunque salga idéntico. La huella se anota al extraer su texto.
 */
export async function registrarDocumentoGenerado(
  tx: Transaccion,
  proyectoId: string,
  anterior: string | null,
  { nombre, ...archivo }: ArchivoGenerado,
): Promise<{ documentoId: string; versionId: string }> {
  const [vigente] = anterior
    ? await tx
        .select({ id: documentos.id })
        .from(documentos)
        .where(and(eq(documentos.id, anterior), isNull(documentos.eliminadoEn)))
        .for("update")
    : [];
  if (!vigente) {
    const { id, versionId } = await agregarDocumento(tx, { proyectoId, nombre, subidoPor: null, ...archivo });
    return { documentoId: id, versionId };
  }

  await tx.update(documentos).set({ nombre }).where(eq(documentos.id, vigente.id));
  const { versionId } = await agregarVersion(tx, { documentoId: vigente.id, creadaPor: null, sha256: null, ...archivo });
  return { documentoId: vigente.id, versionId };
}
