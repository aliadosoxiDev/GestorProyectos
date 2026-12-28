import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos, type NuevoProyecto } from "@/db/schema";

type Cambios = Pick<NuevoProyecto, "nombre" | "nombreCorto" | "bpin" | "idMga" | "contribuyente" | "radicadoEn">;

/**
 * A diferencia de `actualizarProyecto`, sirve en cualquier estado: el nombre
 * definitivo y el BPIN llegan cuando el proyecto se registra en la MGA, ya
 * lejos del borrador. Devuelve null si el proyecto no existe.
 */
export async function actualizarDatosRegistro(id: string, cambios: Cambios) {
  const [proyecto] = await db.update(proyectos).set(cambios).where(eq(proyectos.id, id)).returning({ id: proyectos.id });
  return proyecto ?? null;
}
