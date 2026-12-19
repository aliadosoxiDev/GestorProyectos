import "server-only";
import { db } from "@/db";
import { observacionesRadicacion, type EmisorObservacion } from "@/db/schema";

/** Registra una observación que la ART o el ministerio dejó al proyecto radicado. */
export async function registrarObservacion(datos: {
  proyectoId: string;
  emisor: EmisorObservacion;
  entidad: string | null;
  texto: string;
  recibidaEl: string;
  plazo: string | null;
  usuarioId: string;
}) {
  const { usuarioId, ...observacion } = datos;
  const [fila] = await db
    .insert(observacionesRadicacion)
    .values({ ...observacion, registradaPor: usuarioId })
    .returning({ id: observacionesRadicacion.id });
  return fila;
}
