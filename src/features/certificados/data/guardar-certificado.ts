import "server-only";
import { and, eq, isNull, max } from "drizzle-orm";
import { db } from "@/db";
import { certificados, documentos, versionesDocumento, type CertificadoRedactado } from "@/db/schema";

type Archivo = { nombre: string; storagePath: string; mimeType: string; tamanoBytes: number };

type Transaccion = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Deja el archivo en el expediente: si el documento de una corrida anterior
 * sigue ahí, el nuevo queda como su versión siguiente y la anterior se
 * conserva, como al reemplazar un documento a mano. Si alguien lo quitó, crea
 * uno nuevo.
 */
async function registrar(tx: Transaccion, proyectoId: string, anterior: string | null, { nombre, ...archivo }: Archivo) {
  const [vigente] = anterior
    ? await tx
        .select({ id: documentos.id })
        .from(documentos)
        .where(and(eq(documentos.id, anterior), isNull(documentos.eliminadoEn)))
        .for("update")
    : [];

  let documentoId: string;
  let numero = 1;
  if (vigente) {
    documentoId = vigente.id;
    const [{ ultimo }] = await tx
      .select({ ultimo: max(versionesDocumento.numero) })
      .from(versionesDocumento)
      .where(eq(versionesDocumento.documentoId, documentoId));
    numero = (ultimo ?? 0) + 1;
    await tx.update(documentos).set({ nombre }).where(eq(documentos.id, documentoId));
  } else {
    const [nuevo] = await tx.insert(documentos).values({ proyectoId, nombre, subidoPor: null }).returning({ id: documentos.id });
    documentoId = nuevo.id;
  }

  const [version] = await tx
    .insert(versionesDocumento)
    .values({ documentoId, numero, ...archivo, creadaPor: null })
    .returning({ id: versionesDocumento.id });
  await tx.update(documentos).set({ versionActualId: version.id }).where(eq(documentos.id, documentoId));
  return { documentoId, versionId: version.id };
}

/**
 * Registra en el expediente el Word del certificado y, si lo lleva, su anexo
 * en Excel, y deja el certificado listo. Devuelve las versiones creadas para
 * extraer su texto.
 */
export async function guardarCertificado({
  proyectoId,
  tipo,
  documento,
  anexo,
  ...datos
}: {
  proyectoId: string;
  tipo: string;
  documento: Archivo;
  anexo: Archivo | null;
  contenido: CertificadoRedactado;
  pendientes: string[];
  fuentes: string[];
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}) {
  return db.transaction(async (tx) => {
    const donde = and(eq(certificados.proyectoId, proyectoId), eq(certificados.tipo, tipo));
    const [actual] = await tx
      .select({ documentoId: certificados.documentoId, anexoDocumentoId: certificados.anexoDocumentoId })
      .from(certificados)
      .where(donde);
    if (!actual) throw new Error(`El certificado ${tipo} no está preparado para el proyecto ${proyectoId}`);

    const principal = await registrar(tx, proyectoId, actual.documentoId, documento);
    const delAnexo = anexo ? await registrar(tx, proyectoId, actual.anexoDocumentoId, anexo) : null;

    await tx
      .update(certificados)
      .set({
        ...datos,
        estado: "listo",
        error: null,
        documentoId: principal.documentoId,
        // Sin anexo nuevo, el de antes sigue en el expediente pero ya no es de este certificado.
        anexoDocumentoId: delAnexo?.documentoId ?? null,
        finalizadoEn: new Date(),
      })
      .where(donde);
    return { versiones: [principal.versionId, ...(delAnexo ? [delAnexo.versionId] : [])] };
  });
}
