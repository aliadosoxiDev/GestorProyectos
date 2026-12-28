import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/**
 * Una solicitud de cotización con lo que Hugo redactó, para armar su Excel.
 * Null si no existe, no está lista, o el Word ya no es el que escribió Hugo:
 * si alguien lo cambió a mano, el Excel no coincidiría con él.
 */
export async function obtenerCotizacion(proyectoId: string, certificadoId: string) {
  const fila = await db.query.certificados.findFirst({
    where: and(eq(certificados.id, certificadoId), eq(certificados.proyectoId, proyectoId), eq(certificados.tipo, "cotizacion"), eq(certificados.estado, "listo")),
    columns: { ambito: true, contenido: true, versionGeneradaId: true },
    with: { documento: { columns: { versionActualId: true, eliminadoEn: true } }, proyecto: { columns: { nombre: true } } },
  });
  if (!fila?.contenido || !fila.documento || fila.documento.eliminadoEn || fila.documento.versionActualId !== fila.versionGeneradaId) return null;
  return { ambito: fila.ambito, contenido: fila.contenido, proyecto: fila.proyecto.nombre };
}
