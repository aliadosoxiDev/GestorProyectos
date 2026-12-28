import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados, planesCertificados, type FichaMaestra } from "@/db/schema";
import { sumarIndicacion } from "./sumar-indicacion";

/**
 * Deja en cola todos los documentos activos por algo que los toca a todos: un
 * `cambio` que pide el equipo, que también queda en el plan para los que se
 * agreguen después, o una `fichaMaestra` con un dato nuevo. `actualizado` es el
 * plan que vio quien lo pide: si cambió, no toca nada.
 */
export async function encolarPaquete({ proyectoId, actualizado, cambio, fichaMaestra }: { proyectoId: string; actualizado: Date; cambio?: string; fichaMaestra?: FichaMaestra }) {
  return db.transaction(async (tx) => {
    const [plan] = await tx
      .update(planesCertificados)
      .set({
        revision: null,
        // En milisegundos, como lo lee la página: con now() la próxima comparación no coincidiría.
        updatedAt: new Date(),
        ...(cambio ? { indicaciones: sumarIndicacion(planesCertificados.indicaciones, cambio) } : {}),
        ...(fichaMaestra ? { fichaMaestra } : {}),
      })
      .where(and(eq(planesCertificados.proyectoId, proyectoId), eq(planesCertificados.estado, "listo"), eq(planesCertificados.updatedAt, actualizado)))
      .returning({ id: planesCertificados.id });
    if (!plan) throw new Error("El paquete cambió. Actualiza la página.");
    return tx
      .update(certificados)
      .set({
        estado: "pendiente",
        error: null,
        finalizadoEn: null,
        updatedAt: sql`now()`,
        ...(cambio ? { indicaciones: sumarIndicacion(certificados.indicaciones, cambio) } : {}),
      })
      .where(and(eq(certificados.proyectoId, proyectoId), eq(certificados.descartado, false)))
      .returning({ id: certificados.id });
  });
}
