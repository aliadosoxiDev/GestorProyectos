import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { certificados, documentos as documentosTabla, planesCertificados } from "@/db/schema";
import { obtenerAtrasados } from "@/features/alcance/data/obtener-atrasados";
import { contextoCertificados } from "./contexto-certificados";
import { conIdDelProyecto, PaqueteDesactualizadoError, vigenciaFicha } from "../domain/ficha-maestra";

/**
 * Lo que Hugo usa para el paquete: el proyecto, el expediente con los
 * metadatos de su texto, la última idea aprobada y el presupuesto si existen,
 * el plan con el anexo y las indicaciones del equipo, y los documentos que se
 * piden (`ids`). Null si el proyecto no existe.
 */
export async function obtenerInsumosCertificados({ proyectoId, ids = [] }: { proyectoId: string; ids?: readonly string[] }) {
  const [contexto, expediente, plan, pedidos, generados, atrasados] = await Promise.all([
    contextoCertificados(proyectoId),
    expedienteConMetadatos(proyectoId),
    db.query.planesCertificados.findFirst({
      where: eq(planesCertificados.proyectoId, proyectoId),
      columns: { estado: true, fichaMaestra: true, anexoDocumentoId: true, anexo: true, resumen: true, indicaciones: true },
    }),
    ids.length
      ? db
          .select({
            id: certificados.id,
            tipo: certificados.tipo,
            ambito: certificados.ambito,
            motivo: certificados.motivo,
            indicaciones: certificados.indicaciones,
            updatedAt: certificados.updatedAt,
            versionDocumentoId: documentosTabla.versionActualId,
          })
          .from(certificados)
          .leftJoin(documentosTabla, and(eq(certificados.documentoId, documentosTabla.id), isNull(documentosTabla.eliminadoEn)))
          .where(and(eq(certificados.proyectoId, proyectoId), inArray(certificados.id, [...ids])))
      : Promise.resolve([]),
    db.select({ id: certificados.documentoId }).from(certificados).where(eq(certificados.proyectoId, proyectoId)),
    obtenerAtrasados(proyectoId),
  ]);
  if (!contexto) return null;
  const excluir = new Set(generados.map(d => d.id));
  const documentos = expediente.filter(d => !excluir.has(d.id) && d.id !== plan?.anexoDocumentoId);
  if (plan && plan.estado !== "listo") {
    plan.anexo = null;
    plan.fichaMaestra = null;
    plan.resumen = null;
  }
  if (plan?.fichaMaestra) plan.fichaMaestra = conIdDelProyecto(plan.fichaMaestra, contexto.proyecto.idMga);
  const versionAnexo = (plan?.anexo && expediente.find(d => d.id === plan.anexoDocumentoId)?.versionId) || null;
  if (ids.length && plan?.fichaMaestra && ((plan.fichaMaestra.huellaInterna && plan.fichaMaestra.huellaInterna !== contexto.huellaInterna) || vigenciaFicha(plan.fichaMaestra, documentos.map(d => d.versionId), versionAnexo).desactualizado)) {
    throw new PaqueteDesactualizadoError();
  }
  return { ...contexto, documentos, plan: plan ?? null, pedidos, presupuestoAtrasado: atrasados.some((a) => a.pieza === "presupuesto") };
}

export type InsumosCertificados = NonNullable<Awaited<ReturnType<typeof obtenerInsumosCertificados>>>;
