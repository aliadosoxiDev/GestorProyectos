import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { memoriaProyecto } from "@/db/schema";

export async function leerMemoria(proyectoId: string) {
  const [fila] = await db.select().from(memoriaProyecto).where(eq(memoriaProyecto.proyectoId, proyectoId));
  return fila ?? { proyectoId, revision: 0, instrucciones: "", resumen: "", falloEn: null };
}
