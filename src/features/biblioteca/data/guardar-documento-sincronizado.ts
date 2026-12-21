import "server-only";
import { eq } from "drizzle-orm";
import { cargarProductosDnp } from "@/db/cargar-productos-dnp";
import { db } from "@/db";
import {
  documentosBiblioteca,
  parametrosEvaluacion,
  type CategoriaBiblioteca,
  type EstadoTexto,
  type FaseProyecto,
  type Modalidad,
  type OpcionVinculacion,
  type UsoReferencia,
} from "@/db/schema";
import { reemplazarSecciones, type SeccionParaGuardar } from "./guardar-texto-biblioteca";

/** El texto que se extrajo del archivo descargado, antes de guardarlo. */
export type ExtraccionSincronizada = {
  estado: EstadoTexto;
  versionExtraccion: number;
  paginas: number;
  texto: string | null;
  tokens: number;
  secciones: SeccionParaGuardar[];
};

export type NuevoDocumentoSincronizado = {
  catalogo?: { productos: Parameters<typeof cargarProductosDnp>[1] } | { parametros: typeof parametrosEvaluacion.$inferInsert };
  slug: string;
  titulo: string;
  descripcion: string;
  categoria: CategoriaBiblioteca;
  version: string | null;
  modalidades: Modalidad[];
  opciones: OpcionVinculacion[] | null;
  fases: FaseProyecto[] | null;
  /** Solo al crearlo: en una actualización se respeta quién lo lee. */
  usos: UsoReferencia[];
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
  extraccion: ExtraccionSincronizada;
};

/**
 * Inserta un documento sincronizado o actualiza el existente cuando su archivo
 * cambió en la fuente oficial. El binario, el texto y las secciones se guardan
 * en una sola transacción: el documento nunca queda sin texto mientras se
 * actualiza, y los agentes leen la versión anterior hasta que la nueva está
 * completa. Devuelve el `storagePathAnterior` si se reemplazó el binario para
 * poder limpiarlo en Storage. Si con ese id hay un archivo que no es de la ART
 * (lo subió el equipo o es un modelo de la firma), no lo toca y devuelve
 * `conflicto`.
 */
export async function guardarDocumentoSincronizado({ catalogo, usos, extraccion: { secciones, ...texto }, ...datos }: NuevoDocumentoSincronizado) {
  return db.transaction(async (tx) => {
    const existente = await tx.query.documentosBiblioteca.findFirst({
      where: eq(documentosBiblioteca.slug, datos.slug),
      columns: { id: true, storagePath: true, fuenteExterna: true },
    });

    if (existente && existente.fuenteExterna !== datos.fuenteExterna) return { conflicto: true as const, slug: datos.slug };

    if (catalogo && "productos" in catalogo) await cargarProductosDnp(tx, catalogo.productos);
    if (catalogo && "parametros" in catalogo) {
      await tx.insert(parametrosEvaluacion).values(catalogo.parametros).onConflictDoNothing();
    }

    const comunes = {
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
      ...texto,
      fuenteExterna: datos.fuenteExterna,
      origenUrl: datos.origenUrl,
      origenEntidadId: datos.origenEntidadId,
      origenEtag: datos.origenEtag,
      origenLastModified: datos.origenLastModified,
      sincronizadoEn: datos.ahora,
      verificadoEn: datos.ahora,
      retiradoDeFuente: false,
    };

    if (existente) {
      await tx.update(documentosBiblioteca).set(comunes).where(eq(documentosBiblioteca.id, existente.id));
      await reemplazarSecciones(tx, existente.id, secciones);
      return {
        conflicto: false as const,
        id: existente.id,
        slug: datos.slug,
        nuevo: false,
        storagePathAnterior: existente.storagePath !== datos.storagePath ? existente.storagePath : null,
      };
    }

    const [creado] = await tx
      .insert(documentosBiblioteca)
      .values({ slug: datos.slug, ...comunes, usos, subidoPor: null })
      .returning({ id: documentosBiblioteca.id, slug: documentosBiblioteca.slug });
    await reemplazarSecciones(tx, creado.id, secciones);

    return { conflicto: false as const, id: creado.id, slug: creado.slug, nuevo: true, storagePathAnterior: null };
  });
}
