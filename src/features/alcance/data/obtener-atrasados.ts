import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { alcances, cambiosAlcance, formatosLlenados, formulaciones, ideaciones, modelosMga, presupuestos } from "@/db/schema";
import { atrasadosPorAlcance, type Atrasado } from "../domain/atrasados";

/**
 * Lo que se hizo con un alcance anterior. Cuenta desde que empezó la corrida:
 * un cambio confirmado mientras Hugo trabajaba no alcanzó a entrar.
 */
export async function obtenerAtrasados(proyectoId: string): Promise<Atrasado[]> {
  const cambios = await db
    .select({ diferencia: cambiosAlcance.diferencia, resueltoEn: cambiosAlcance.resueltoEn })
    .from(cambiosAlcance)
    .where(and(eq(cambiosAlcance.proyectoId, proyectoId), eq(cambiosAlcance.estado, "confirmado")));
  if (cambios.length === 0) return [];

  const [[alcance], [idea], [formato], [presupuesto], [mga], [documento]] = await Promise.all([
    db.select({ alDia: alcances.alDia }).from(alcances).where(eq(alcances.proyectoId, proyectoId)),
    // Una idea rechazada no pone al día la que sigue valiendo.
    db.select({ en: ideaciones.createdAt }).from(ideaciones).where(and(eq(ideaciones.proyectoId, proyectoId), isNotNull(ideaciones.perfil), ne(ideaciones.estado, "rechazada"))).orderBy(desc(ideaciones.createdAt)).limit(1),
    db.select({ en: formatosLlenados.finalizadoEn }).from(formatosLlenados).where(and(eq(formatosLlenados.proyectoId, proyectoId), eq(formatosLlenados.estado, "listo"))).orderBy(asc(formatosLlenados.finalizadoEn)).limit(1),
    // Una corrida fallida deja el presupuesto de antes y no dice de cuándo es: se toma el primero.
    db
      .select({ en: sql`case when ${presupuestos.estado} = 'listo' then coalesce(${presupuestos.armandoDesde}, ${presupuestos.finalizadoEn}, ${presupuestos.createdAt}) else ${presupuestos.createdAt} end`.mapWith(presupuestos.createdAt) })
      .from(presupuestos)
      .where(and(eq(presupuestos.proyectoId, proyectoId), isNotNull(presupuestos.presupuesto), inArray(presupuestos.estado, ["listo", "fallido"]))),
    // El modelo se vuelve a armar sobre la misma fila: es tan reciente como la idea de donde salió.
    db
      .select({ en: sql`greatest(${modelosMga.createdAt}, ${ideaciones.createdAt})`.mapWith(modelosMga.createdAt) })
      .from(modelosMga)
      .leftJoin(ideaciones, sql`${ideaciones.id}::text = ${modelosMga.fuentes}->>'ideacionId'`)
      .where(eq(modelosMga.proyectoId, proyectoId)),
    db.select({ en: formulaciones.createdAt }).from(formulaciones).where(and(eq(formulaciones.proyectoId, proyectoId), isNotNull(formulaciones.documento))).orderBy(desc(formulaciones.createdAt)).limit(1),
  ]);
  return atrasadosPorAlcance({ idea: idea?.en, formatos: formato?.en, presupuesto: presupuesto?.en, mga: mga?.en, documento: documento?.en }, cambios, alcance?.alDia ?? {});
}
