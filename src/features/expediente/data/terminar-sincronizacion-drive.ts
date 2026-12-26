import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { carpetasDrive, type ArchivoOmitidoDrive } from "@/db/schema";

/**
 * Deja constancia de cómo terminó una sincronización. Sin error, la fecha
 * cuenta como última sincronización. `sin_acceso` cuando Drive dijo que la
 * cuenta ya no ve la carpeta: lo copiado se conserva. Con `carpetaId` no toca
 * la carpeta que se haya vinculado después de empezar. Con `faltan` terminó una
 * tanda y no la carpeta: la fecha no cambia, para no dar por completo un
 * expediente al que le siguen llegando archivos.
 */
export async function terminarSincronizacionDrive(
  proyectoId: string,
  resultado: { error: null; omitidos: ArchivoOmitidoDrive[]; faltan?: number } | { error: string; sinAcceso: boolean },
  carpetaId?: string,
) {
  await db
    .update(carpetasDrive)
    .set(
      resultado.error === null
        ? {
            ...(resultado.faltan ? {} : { ultimaSincronizacion: new Date() }),
            ultimoError: null,
            omitidos: resultado.faltan ? [...resultado.omitidos, { ruta: "", motivo: "", porCopiar: resultado.faltan }] : resultado.omitidos,
            // Si había perdido el acceso y ya lo recuperó, vuelve a estar activa. Una pausada sigue pausada.
            estado: sql`case when ${carpetasDrive.estado} = 'sin_acceso' then 'activa'::estado_carpeta_drive else ${carpetasDrive.estado} end`,
          }
        : { ultimoError: resultado.error, ...(resultado.sinAcceso ? { estado: "sin_acceso" as const } : {}) },
    )
    .where(and(eq(carpetasDrive.proyectoId, proyectoId), carpetaId ? eq(carpetasDrive.carpetaId, carpetaId) : undefined));
}
