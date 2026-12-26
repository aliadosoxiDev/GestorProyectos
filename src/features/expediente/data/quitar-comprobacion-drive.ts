import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { carpetasDrive } from "@/db/schema";

/**
 * Quita el aviso de que se están comprobando archivos que no aparecieron, sin
 * tocar el resto de `omitidos`: otra sincronización pudo cambiarlo entretanto.
 * Conserva `updated_at`, que la tarjeta usa para saber si terminó una corrida.
 */
export async function quitarComprobacionDrive(proyectoId: string, carpetaId: string) {
  await db
    .update(carpetasDrive)
    .set({
      omitidos: sql`(
        select coalesce(jsonb_agg(o.valor order by o.orden), '[]'::jsonb)
        from jsonb_array_elements(${carpetasDrive.omitidos}) with ordinality as o(valor, orden)
        where not (o.valor ? 'comprobando')
      )`,
      updatedAt: sql`${carpetasDrive.updatedAt}`,
    })
    .where(and(eq(carpetasDrive.proyectoId, proyectoId), eq(carpetasDrive.carpetaId, carpetaId)));
}
