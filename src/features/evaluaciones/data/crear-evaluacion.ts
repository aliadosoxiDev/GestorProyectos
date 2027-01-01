import "server-only";
import { and, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, proyectos } from "@/db/schema";
import { limiteVencimiento } from "../domain/estados";

/**
 * Crea una evaluación pendiente si no hay otra vigente corriendo para el proyecto.
 * Toma bloqueo sobre la fila del proyecto para que dos pedidos a la vez no
 * lancen dos corridas, y da por vencidas solo las evaluaciones en proceso que
 * ya pasaron el límite sin avanzar. Devuelve null si sigue habiendo una vigente.
 */
export async function crearEvaluacion(valores: { proyectoId: string; iniciadaPor: string }) {
  return db.transaction(async (tx) => {
    await tx.select({ id: proyectos.id }).from(proyectos).where(eq(proyectos.id, valores.proyectoId)).for("update");
    const ahora = new Date();
    const limite = limiteVencimiento(ahora);

    // Vence solo las corridas en proceso que superaron el límite sin avanzar.
    await tx
      .update(evaluaciones)
      .set({
        estado: "fallida",
        error: "Hugo dejó de avanzar y se dio por vencida.",
        finalizadaEn: ahora,
        updatedAt: ahora,
      })
      .where(
        and(
          eq(evaluaciones.proyectoId, valores.proyectoId),
          inArray(evaluaciones.estado, ["pendiente", "en_curso"]),
          lt(evaluaciones.updatedAt, limite),
        ),
      );

    const [enCurso] = await tx
      .select({ id: evaluaciones.id })
      .from(evaluaciones)
      .where(and(eq(evaluaciones.proyectoId, valores.proyectoId), inArray(evaluaciones.estado, ["pendiente", "en_curso"])))
      .limit(1);
    if (enCurso) return null;
    const [evaluacion] = await tx.insert(evaluaciones).values(valores).returning({ id: evaluaciones.id });
    return evaluacion;
  });
}
