import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { modelosMga, versionesModeloMga, type MotivoVersionModelo } from "@/db/schema";

/**
 * Toma una foto inmutable del modelo vigente del proyecto. Lee y copia en una
 * transacción con la fila bloqueada, para que la foto sea exactamente la
 * versión guardada. Devuelve la versión fotografiada, o null si el proyecto no
 * tiene modelo.
 */
export async function registrarVersionModeloMga({
  proyectoId,
  motivo,
  creadaPor,
  nota = null,
}: {
  proyectoId: string;
  motivo: MotivoVersionModelo;
  creadaPor: string | null;
  nota?: string | null;
}): Promise<number | null> {
  return db.transaction(async (tx) => {
    const [vigente] = await tx
      .select({ version: modelosMga.version, modelo: modelosMga.modelo, fuentes: modelosMga.fuentes })
      .from(modelosMga)
      .where(eq(modelosMga.proyectoId, proyectoId))
      .for("update");
    if (!vigente) return null;
    await tx.insert(versionesModeloMga).values({ proyectoId, motivo, nota, creadaPor, ...vigente });
    return vigente.version;
  });
}
