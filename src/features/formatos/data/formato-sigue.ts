import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

type Corrida = { proyectoId: string; formato: string; corrida: Date };

/** La fila del formato mientras la llena esa corrida (ver `marcarFormatoLlenando`). */
export const enCorrida = ({ proyectoId, formato, corrida }: Corrida) =>
  and(
    eq(formatosLlenados.proyectoId, proyectoId),
    eq(formatosLlenados.formato, formato),
    eq(formatosLlenados.estado, "llenando"),
    eq(formatosLlenados.updatedAt, corrida),
  );

/** Si esa corrida sigue llenando el formato: nadie la detuvo ni se pidió otra. */
export async function formatoSigue(corrida: Corrida) {
  return (await db.select({ id: formatosLlenados.id }).from(formatosLlenados).where(enCorrida(corrida))).length > 0;
}
