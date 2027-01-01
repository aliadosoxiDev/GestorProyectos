import "server-only";
import { and, asc, eq, isNull, not } from "drizzle-orm";
import { db } from "@/db";
import { escritaPorHugo } from "@/db/expediente";
import { archivosDrive, carpetasDrive, documentos, versionesDocumento } from "@/db/schema";
import { agregarVersion } from "./crear-version-documento";

/**
 * Registra en el expediente un archivo descargado de la carpeta de Drive: si
 * es nuevo crea el documento (origen `drive`) con su versión 1, y si ya se
 * había copiado le agrega una versión, salvo que el contenido sea el mismo.
 * Actualiza el nombre, la ruta y la versión de Drive. Es idempotente: si el
 * paso de Inngest se reintenta, el archivo ya registrado entra como versión
 * igual. Con `reemplazaA`, el archivo toma el documento de otro que ya no está
 * en la carpeta. Si el equipo ya había subido a mano el mismo archivo, enlaza ese
 * documento en vez de crear otro: desde ahí lo actualiza la carpeta. Devuelve `descartado` si el equipo quitó el documento del
 * expediente o desvinculó la carpeta mientras se descargaba.
 */
export async function registrarArchivoDrive({
  proyectoId,
  carpetaId,
  archivoId,
  reemplazaA,
  ruta,
  nombre,
  versionDrive,
  md5,
  ...archivo
}: {
  proyectoId: string;
  /** Carpeta de la que se descargó: si ya no es la del proyecto, no se registra. */
  carpetaId: string;
  archivoId: string;
  /** Id en Drive del archivo ausente cuyo documento toma este. */
  reemplazaA?: string;
  ruta: string;
  nombre: string;
  versionDrive: string;
  md5: string | null;
  storagePath: string;
  mimeType: string;
  tamanoBytes: number;
  sha256: string;
}): Promise<{ versionId: string; igual: boolean } | { descartado: true }> {
  return db.transaction(async (tx) => {
    // Bloquea la carpeta: desvincularla espera a que este archivo termine de entrar, y así también lo alcanza.
    const [carpeta] = await tx
      .select({ id: carpetasDrive.id })
      .from(carpetasDrive)
      .where(and(eq(carpetasDrive.proyectoId, proyectoId), eq(carpetasDrive.carpetaId, carpetaId)))
      .for("share");
    if (!carpeta) return { descartado: true };

    const buscar = async (id: string) => {
      const [fila] = await tx
        .select({ id: archivosDrive.id, documentoId: archivosDrive.documentoId, eliminadoEn: documentos.eliminadoEn })
        .from(archivosDrive)
        .leftJoin(documentos, eq(documentos.id, archivosDrive.documentoId))
        .where(and(eq(archivosDrive.proyectoId, proyectoId), eq(archivosDrive.archivoId, id)))
        .for("update", { of: archivosDrive });
      return fila;
    };
    let copiado = await buscar(archivoId);
    if (!copiado && reemplazaA) {
      const anterior = await buscar(reemplazaA);
      // Si el equipo ya decidió sobre el anterior, este entra como documento nuevo.
      if (anterior?.documentoId && !anterior.eliminadoEn) copiado = anterior;
    }
    const estado = { archivoId, ruta, versionDrive, md5, estado: "activo" as const };

    if (!copiado) {
      // Lo que escribió Hugo no se enlaza: lo vuelve a generar sobre su propio documento.
      const [subido] = await tx
        .select({ id: documentos.id, versionId: versionesDocumento.id })
        .from(documentos)
        .innerJoin(versionesDocumento, eq(versionesDocumento.id, documentos.versionActualId))
        .where(
          and(
            eq(documentos.proyectoId, proyectoId),
            eq(documentos.origen, "manual"),
            isNull(documentos.eliminadoEn),
            eq(versionesDocumento.sha256, archivo.sha256),
            not(escritaPorHugo(documentos.id, versionesDocumento.creadaPor, versionesDocumento.id)),
          ),
        )
        .orderBy(asc(documentos.createdAt))
        .limit(1)
        .for("update", { of: documentos });
      if (subido) {
        await tx.update(documentos).set({ nombre, origen: "drive" }).where(eq(documentos.id, subido.id));
        await tx.insert(archivosDrive).values({ proyectoId, documentoId: subido.id, ...estado });
        return { versionId: subido.versionId, igual: true };
      }

      const [doc] = await tx
        .insert(documentos)
        .values({ proyectoId, nombre, origen: "drive", subidoPor: null })
        .returning({ id: documentos.id });
      const [version] = await tx
        .insert(versionesDocumento)
        .values({ documentoId: doc.id, numero: 1, ...archivo, creadaPor: null })
        .returning({ id: versionesDocumento.id });
      await tx.update(documentos).set({ versionActualId: version.id }).where(eq(documentos.id, doc.id));
      await tx.insert(archivosDrive).values({ proyectoId, documentoId: doc.id, ...estado });
      return { versionId: version.id, igual: false };
    }

    if (!copiado.documentoId || copiado.eliminadoEn) return { descartado: true };
    await tx.update(documentos).set({ nombre }).where(eq(documentos.id, copiado.documentoId));
    await tx.update(archivosDrive).set(estado).where(eq(archivosDrive.id, copiado.id));
    return agregarVersion(tx, { documentoId: copiado.documentoId, creadaPor: null, ...archivo });
  });
}
