import "server-only";
import { db } from "@/db";
import { sincronizacionesBiblioteca } from "@/db/schema";

export type EstadoSincronizacionArt = "inactiva" | "en_curso" | "ok" | "error";

export type ActualizacionSincronizacion = {
  fuente: string;
  urlPagina: string;
  estado: EstadoSincronizacionArt;
  ultimaVerificacionEn?: Date;
  ultimoCambioEn?: Date;
  totalDocumentos?: number;
  nuevosUltimoCiclo?: number;
  actualizadosUltimoCiclo?: number;
  error?: string | null;
};

/** Crea o actualiza el registro de estado de una sincronización externa. */
export async function actualizarSincronizacionBiblioteca(datos: ActualizacionSincronizacion) {
  const set: Partial<typeof sincronizacionesBiblioteca.$inferInsert> = {
    urlPagina: datos.urlPagina,
    estado: datos.estado,
    ...(datos.ultimaVerificacionEn !== undefined ? { ultimaVerificacionEn: datos.ultimaVerificacionEn } : {}),
    ...(datos.ultimoCambioEn !== undefined ? { ultimoCambioEn: datos.ultimoCambioEn } : {}),
    ...(datos.totalDocumentos !== undefined ? { totalDocumentos: datos.totalDocumentos } : {}),
    ...(datos.nuevosUltimoCiclo !== undefined ? { nuevosUltimoCiclo: datos.nuevosUltimoCiclo } : {}),
    ...(datos.actualizadosUltimoCiclo !== undefined ? { actualizadosUltimoCiclo: datos.actualizadosUltimoCiclo } : {}),
    ...(datos.error !== undefined ? { error: datos.error } : {}),
  };

  await db
    .insert(sincronizacionesBiblioteca)
    .values({
      fuente: datos.fuente,
      urlPagina: datos.urlPagina,
      estado: datos.estado,
      ultimaVerificacionEn: datos.ultimaVerificacionEn ?? null,
      ultimoCambioEn: datos.ultimoCambioEn ?? null,
      totalDocumentos: datos.totalDocumentos ?? 0,
      nuevosUltimoCiclo: datos.nuevosUltimoCiclo ?? 0,
      actualizadosUltimoCiclo: datos.actualizadosUltimoCiclo ?? 0,
      error: datos.error ?? null,
    })
    .onConflictDoUpdate({
      target: sincronizacionesBiblioteca.fuente,
      set,
    });
}
