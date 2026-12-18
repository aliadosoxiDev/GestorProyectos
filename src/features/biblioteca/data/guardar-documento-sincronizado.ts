import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca, type CategoriaBiblioteca, type FaseProyecto, type Modalidad, type OpcionVinculacion } from "@/db/schema";

export type NuevoDocumentoSincronizado = {
  slug: string;
  titulo: string;
  descripcion: string;
  categoria: CategoriaBiblioteca;
  version: string | null;
  modalidades: Modalidad[];
  opciones: OpcionVinculacion[] | null;
  fases: FaseProyecto[] | null;
  archivo: string;
  storagePath: string;
  mimeType: string;
  tamanoBytes: number;
  sha256: string;
  fuenteExterna: string;
  origenUrl: string;
  origenEntidadId: string | null;
  origenEtag: string | null;
  origenLastModified: string | null;
  ahora: Date;
};

/**
 * Inserta un documento sincronizado o actualiza el existente cuando su archivo
 * cambió en la fuente oficial. Devuelve el `storagePathAnterior` si se
 * reemplazó el binario para poder limpiarlo en Storage.
 */
export async function guardarDocumentoSincronizado(datos: NuevoDocumentoSincronizado) {
  const existente = await db.query.documentosBiblioteca.findFirst({
    where: eq(documentosBiblioteca.slug, datos.slug),
    columns: { id: true, storagePath: true },
  });

  if (existente) {
    await db
      .update(documentosBiblioteca)
      .set({
        titulo: datos.titulo,
        descripcion: datos.descripcion,
        categoria: datos.categoria,
        version: datos.version,
        modalidades: datos.modalidades,
        opciones: datos.opciones,
        fases: datos.fases,
        ubicacionPendiente: false,
        archivo: datos.archivo,
        storagePath: datos.storagePath,
        mimeType: datos.mimeType,
        tamanoBytes: datos.tamanoBytes,
        sha256: datos.sha256,
        estado: null,
        fuenteExterna: datos.fuenteExterna,
        origenUrl: datos.origenUrl,
        origenEntidadId: datos.origenEntidadId,
        origenEtag: datos.origenEtag,
        origenLastModified: datos.origenLastModified,
        sincronizadoEn: datos.ahora,
        verificadoEn: datos.ahora,
        retiradoDeFuente: false,
      })
      .where(eq(documentosBiblioteca.id, existente.id));

    return {
      id: existente.id,
      slug: datos.slug,
      nuevo: false,
      storagePathAnterior: existente.storagePath !== datos.storagePath ? existente.storagePath : null,
    };
  }

  const [creado] = await db
    .insert(documentosBiblioteca)
    .values({
      slug: datos.slug,
      titulo: datos.titulo,
      descripcion: datos.descripcion,
      categoria: datos.categoria,
      version: datos.version,
      modalidades: datos.modalidades,
      opciones: datos.opciones,
      fases: datos.fases,
      ubicacionPendiente: false,
      archivo: datos.archivo,
      storagePath: datos.storagePath,
      mimeType: datos.mimeType,
      tamanoBytes: datos.tamanoBytes,
      sha256: datos.sha256,
      estado: null,
      fuenteExterna: datos.fuenteExterna,
      origenUrl: datos.origenUrl,
      origenEntidadId: datos.origenEntidadId,
      origenEtag: datos.origenEtag,
      origenLastModified: datos.origenLastModified,
      sincronizadoEn: datos.ahora,
      verificadoEn: datos.ahora,
      retiradoDeFuente: false,
      subidoPor: null,
    })
    .returning({ id: documentosBiblioteca.id, slug: documentosBiblioteca.slug });

  return { id: creado.id, slug: creado.slug, nuevo: true, storagePathAnterior: null };
}
