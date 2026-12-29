import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { detenidasAlFinal } from "@/db/detenidas";
import { expedienteConMetadatos } from "@/db/expediente";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { obtenerAlcanceModelo } from "@/features/mga/data/obtener-alcance-modelo";
import { obtenerAlcancePresupuesto } from "@/features/presupuesto/data/obtener-alcance-presupuesto";
import { evaluaciones, formulaciones, ideaciones, modelosMga, presupuestos, proyectos } from "@/db/schema";

/**
 * Lo que Hugo necesita para contestar en un hilo de Estructuración o
 * Formulación: el proyecto, el expediente con el texto que tenga guardado, la
 * idea aprobada, la última evaluación con sus resultados, el presupuesto y el
 * cronograma, la última formulación, el modelo MGA y el
 * paquete de certificados. Null si el proyecto no existe.
 */
export async function obtenerContextoFase(proyectoId: string) {
  const [proyecto, docs, idea, evaluacion, presupuesto, formulacion, modelo, certificados, alcance, alcanceModelo] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    expedienteConMetadatos(proyectoId),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
    db.query.evaluaciones.findFirst({
      where: eq(evaluaciones.proyectoId, proyectoId),
      orderBy: [detenidasAlFinal(evaluaciones), desc(evaluaciones.createdAt)],
      with: {
        // Desde cuándo se exige cada requisito y de dónde sale (fase 8 del modelo MGA).
        resultados: { with: { requisito: { columns: { exigibleDesde: true, verificaCon: true, responsable: true } } } },
        // Para saber qué cambió en el expediente desde que se evaluó.
        versiones: { columns: { versionId: true, nombre: true }, with: { version: { columns: { documentoId: true } } } },
      },
    }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) }),
    db.query.formulaciones.findFirst({
      where: eq(formulaciones.proyectoId, proyectoId),
      orderBy: [detenidasAlFinal(formulaciones), desc(formulaciones.createdAt)],
    }),
    db.query.modelosMga.findFirst({ where: eq(modelosMga.proyectoId, proyectoId) }),
    listarCertificados(proyectoId),
    obtenerAlcancePresupuesto(proyectoId),
    obtenerAlcanceModelo(proyectoId),
  ]);
  if (!proyecto) return null;
  return {
    proyecto,
    documentos: docs,
    idea: idea?.perfil ?? null,
    evaluacion: evaluacion ?? null,
    presupuesto: presupuesto ?? null,
    formulacion: formulacion ?? null,
    modelo: modelo ?? null,
    certificados,
    /** Las cantidades del alcance confirmado, para comparar el presupuesto. */
    alcance,
    /** Las sedes del alcance confirmado, para las metas de la MGA que las cuentan. */
    alcanceModelo,
  };
}

export type ContextoFase = NonNullable<Awaited<ReturnType<typeof obtenerContextoFase>>>;
