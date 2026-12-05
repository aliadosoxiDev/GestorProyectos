import "server-only";
import { eq, ilike, sql } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

const COLUMNAS = { id: proyectos.id, nombre: proyectos.nombre, bpin: proyectos.bpin, entidad: proyectos.entidad };

/** Máximo de candidatos cuando la referencia es parte de varios nombres. */
const MAX_CANDIDATOS = 6;

/**
 * Proyectos a que se refiere el chat de cartera: por BPIN exacto si son solo
 * números y, si no, por nombre exacto sin distinguir mayúsculas. Si nada
 * coincide del todo, los que contienen la referencia en el nombre. Así el
 * modelo nunca necesita el id interno.
 */
export async function buscarProyectosPorReferencia(referencia: string) {
  const texto = referencia.trim();
  if (!texto) return [];

  if (/^\d+$/.test(texto)) {
    const porBpin = await db.select(COLUMNAS).from(proyectos).where(eq(proyectos.bpin, texto));
    if (porBpin.length > 0) return porBpin;
  }

  const exactos = await db
    .select(COLUMNAS)
    .from(proyectos)
    .where(sql`lower(${proyectos.nombre}) = lower(${texto})`);
  if (exactos.length > 0) return exactos;

  const patron = `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return db.select(COLUMNAS).from(proyectos).where(ilike(proyectos.nombre, patron)).limit(MAX_CANDIDATOS);
}
