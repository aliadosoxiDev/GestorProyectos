import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { mismasVersiones } from "../domain/ficha-maestra";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { certificados, ideaciones, planesCertificados, presupuestos, proyectos } from "@/db/schema";

/**
 * Lo que Hugo usa para el paquete: el proyecto, el expediente con los
 * metadatos de su texto, la última idea aprobada y el presupuesto si existen,
 * el plan con el anexo y las indicaciones del equipo, y los documentos que se
 * piden (`ids`). Null si el proyecto no existe.
 */
export async function obtenerInsumosCertificados({ proyectoId, ids = [] }: { proyectoId: string; ids?: readonly string[] }) {
  const [proyecto, expediente, idea, presupuesto, plan, pedidos, generados] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    expedienteConMetadatos(proyectoId),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) }),
    db.query.planesCertificados.findFirst({
      where: eq(planesCertificados.proyectoId, proyectoId),
      columns: { estado: true, fichaMaestra: true, anexoDocumentoId: true, anexo: true, resumen: true, indicaciones: true },
    }),
    ids.length
      ? db
          .select({ id: certificados.id, tipo: certificados.tipo, ambito: certificados.ambito, motivo: certificados.motivo, indicaciones: certificados.indicaciones })
          .from(certificados)
          .where(and(eq(certificados.proyectoId, proyectoId), inArray(certificados.id, [...ids])))
      : Promise.resolve([]),
    db.select({ id: certificados.documentoId }).from(certificados).where(eq(certificados.proyectoId, proyectoId)),
  ]);
  if (!proyecto) return null;
  const excluir = new Set(generados.map(d => d.id));
  const documentos = expediente.filter(d => !excluir.has(d.id) && d.id !== plan?.anexoDocumentoId);
  if (plan && plan.estado !== "listo") {
    plan.anexo = null;
    plan.fichaMaestra = null;
    plan.resumen = null;
  }
  const versionAnexo = expediente.find(d => d.id === plan?.anexoDocumentoId)?.versionId;
  if (ids.length && plan?.fichaMaestra && (!mismasVersiones(plan.fichaMaestra, documentos.map(d => d.versionId)) ||
    (plan.fichaMaestra.versionAnexo ?? null) !== (plan.anexo ? versionAnexo : null))) {
    throw new Error("El expediente cambió desde la planificación. Vuelve a redactar todo para actualizar la ficha y el anexo.");
  }
  return { proyecto, documentos, idea: idea?.perfil ?? null, presupuesto: presupuesto ?? null, plan: plan ?? null, pedidos };
}

export type InsumosCertificados = NonNullable<Awaited<ReturnType<typeof obtenerInsumosCertificados>>>;
