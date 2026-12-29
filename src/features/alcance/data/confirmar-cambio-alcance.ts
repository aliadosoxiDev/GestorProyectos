import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { alcances, cambiosAlcance, evaluaciones, proyectos } from "@/db/schema";
import { ESTADOS_ASISTENTE } from "@/features/proyectos/domain/estados";
import { aplicarDiferencia, sigueVigente } from "../domain/alcance";
import { alcanceCerrado } from "../domain/estados";

export type ResultadoConfirmar = "confirmado" | "ya_resuelto" | "desactualizado" | "cerrado" | "ficha_cerrada";

const mismos = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((m) => b.includes(m));

/**
 * Aplica un cambio propuesto y deja quién lo confirmó. Todo o nada: el alcance,
 * los municipios de la ficha y el registro. Si por otro cambio la diferencia
 * que vio la persona ya no es la que quedaría, no se aplica.
 */
export async function confirmarCambioAlcance(datos: { proyectoId: string; cambioId: string; usuario: { id: string; nombre: string } }): Promise<ResultadoConfirmar> {
  const { proyectoId, cambioId, usuario } = datos;
  return db.transaction(async (tx) => {
    const [proyecto] = await tx
      .select({ estado: proyectos.estado, municipios: proyectos.municipios })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .for("update");
    const [cambio] = await tx.select().from(cambiosAlcance).where(and(eq(cambiosAlcance.id, cambioId), eq(cambiosAlcance.proyectoId, proyectoId)));
    if (!proyecto || cambio?.estado !== "pendiente") return "ya_resuelto";
    if (alcanceCerrado(proyecto.estado)) return "cerrado";

    const [actual] = await tx.select().from(alcances).where(eq(alcances.proyectoId, proyectoId));
    const { activos, revision } = actual ?? { activos: [], revision: 0 };
    if (!sigueVigente(cambio, { activos, revision })) return "desactualizado";

    const { municipios } = cambio.diferencia;
    if (municipios) {
      if (!mismos(proyecto.municipios, municipios.antes)) return "desactualizado";
      const [evaluacion] = await tx.select({ id: evaluaciones.id }).from(evaluaciones).where(eq(evaluaciones.proyectoId, proyectoId)).limit(1);
      if (evaluacion || !(ESTADOS_ASISTENTE as readonly string[]).includes(proyecto.estado)) return "ficha_cerrada";
      await tx.update(proyectos).set({ municipios: municipios.despues }).where(eq(proyectos.id, proyectoId));
    }

    const valores = { activos: aplicarDiferencia(activos, cambio.diferencia), revision: revision + 1 };
    await tx.insert(alcances).values({ proyectoId, ...valores }).onConflictDoUpdate({ target: alcances.proyectoId, set: { ...valores, updatedAt: new Date() } });
    await tx
      .update(cambiosAlcance)
      .set({ estado: "confirmado", resueltoPor: usuario.id, resueltoPorNombre: usuario.nombre, resueltoEn: new Date() })
      .where(eq(cambiosAlcance.id, cambioId));
    return "confirmado";
  });
}
