import "server-only";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";

export async function crearIdeacion(valores: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
  basadaEn: string | null;
}) {
  const [ideacion] = await db.insert(ideaciones).values(valores).returning({ id: ideaciones.id });
  return ideacion;
}
