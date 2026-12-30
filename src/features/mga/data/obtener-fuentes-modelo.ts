import "server-only";
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones, ideaciones, presupuestos, proyectos } from "@/db/schema";
import type { FuentesArmado } from "../domain/armado";
import { obtenerAlcanceModelo } from "./obtener-alcance-modelo";

/**
 * Lo que ya existe del proyecto para armar el modelo: los municipios, la
 * última idea aprobada, los árboles de la formulación (la última aprobada o,
 * si no hay, la última con documento que no falló), el presupuesto con su
 * cronograma y las sedes del alcance confirmado. Null si el proyecto no existe.
 */
export async function obtenerFuentesModelo(proyectoId: string): Promise<FuentesArmado | null> {
  const conDocumento = and(eq(formulaciones.proyectoId, proyectoId), isNotNull(formulaciones.documento));
  const [proyecto, idea, aprobada, ultima, presupuesto, alcance] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId), columns: { municipios: true, otrosTerritorios: true, lineaInversion: true } }),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { id: true, perfil: true, createdAt: true },
    }),
    db.query.formulaciones.findFirst({
      where: and(conDocumento, eq(formulaciones.estado, "aprobada")),
      orderBy: [desc(formulaciones.createdAt)],
      columns: { id: true, documento: true },
    }),
    db.query.formulaciones.findFirst({
      where: and(conDocumento, ne(formulaciones.estado, "fallida")),
      orderBy: [desc(formulaciones.createdAt)],
      columns: { id: true, documento: true },
    }),
    db.query.presupuestos.findFirst({
      where: eq(presupuestos.proyectoId, proyectoId),
      columns: { version: true, presupuesto: true, cronograma: true },
    }),
    obtenerAlcanceModelo(proyectoId),
  ]);
  if (!proyecto) return null;

  const formulacion = aprobada ?? ultima;
  return {
    // Los de todos sus departamentos, si cubre varios.
    proyecto: { lineaInversion: proyecto.lineaInversion, municipios: [...new Set([...proyecto.municipios, ...proyecto.otrosTerritorios.flatMap((t) => t.municipios)])] },
    idea: idea?.perfil ? { id: idea.id, perfil: idea.perfil, creadaEn: idea.createdAt } : null,
    formulacion: formulacion?.documento
      ? { id: formulacion.id, arbolProblemas: formulacion.documento.arbolProblemas, arbolObjetivos: formulacion.documento.arbolObjetivos }
      : null,
    presupuesto: presupuesto ?? null,
    alcance,
  };
}
