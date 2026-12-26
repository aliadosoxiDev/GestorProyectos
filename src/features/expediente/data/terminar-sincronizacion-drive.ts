import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { carpetasDrive, type ArchivoOmitidoDrive } from "@/db/schema";

/**
 * Deja constancia de cómo terminó una sincronización. Sin error, la fecha
 * cuenta como última sincronización. `sin_acceso` cuando Drive dijo que la
 * cuenta ya no ve la carpeta: lo copiado se conserva. Con `carpetaId` no toca
 * la carpeta que se haya vinculado después de empezar.
 */
export async function terminarSincronizacionDrive(
  proyectoId: string,
  resultado: { error: null; omitidos: ArchivoOmitidoDrive[] } | { error: string; sinAcceso: boolean },
  carpetaId?: string,
) {
  await db
    .update(carpetasDrive)
    .set(
      resultado.error === null
        ? {
            ultimaSincronizacion: new Date(),
            ultimoError: null,
            omitidos: resultado.omitidos,
            // Si había perdido el acceso y ya lo recuperó, vuelve a sincronizarse cada hora. Una pausada sigue pausada.
            estado: sql`case when ${carpetasDrive.estado} = 'sin_acceso' then 'activa'::estado_carpeta_drive else ${carpetasDrive.estado} end`,
          }
        : { ultimoError: resultado.error, ...(resultado.sinAcceso ? { estado: "sin_acceso" as const } : {}) },
    )
    .where(and(eq(carpetasDrive.proyectoId, proyectoId), carpetaId ? eq(carpetasDrive.carpetaId, carpetaId) : undefined));
}
