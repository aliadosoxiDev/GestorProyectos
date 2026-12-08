import "server-only";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

export async function crearFormulacion(valores: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
  basadaEn: string | null;
}) {
  const [formulacion] = await db.insert(formulaciones).values(valores).returning({ id: formulaciones.id });
  return formulacion;
}
