import "server-only";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/**
 * Suma al paquete los documentos que Hugo propuso, en cola. Los que ya
 * estaban siguen igual (ya quedaron en cola al lanzar el paquete) y los que
 * el equipo quitó no vuelven.
 */
export async function agregarPropuestos({
  proyectoId,
  filas,
  indicaciones,
}: {
  proyectoId: string;
  filas: readonly { tipo: string; ambito: string; motivo: string }[];
  indicaciones: string | null;
}) {
  if (filas.length === 0) return;
  await db
    .insert(certificados)
    .values(filas.map((f) => ({ proyectoId, ...f, indicaciones })))
    .onConflictDoNothing();
}
