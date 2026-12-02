import "server-only";
import { db } from "@/db";
import { evaluaciones } from "@/db/schema";

export async function crearEvaluacion(valores: { proyectoId: string; iniciadaPor: string }) {
  const [evaluacion] = await db.insert(evaluaciones).values(valores).returning({ id: evaluaciones.id });
  return evaluacion;
}
