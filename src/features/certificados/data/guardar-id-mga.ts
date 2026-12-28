import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { contextoCertificados } from "./contexto-certificados";

/**
 * Guarda en la ficha del proyecto el ID MGA que el equipo escribió en el
 * paquete, si no tenía uno. Devuelve la huella que queda, para que ese cambio
 * no dé por desactualizado el paquete donde se escribió. Null si no lo guardó.
 */
export async function guardarIdMga(proyectoId: string, idMga: string) {
  const [fila] = await db.update(proyectos).set({ idMga }).where(and(eq(proyectos.id, proyectoId), isNull(proyectos.idMga))).returning({ id: proyectos.id });
  return fila ? ((await contextoCertificados(proyectoId))?.huellaInterna ?? null) : null;
}
