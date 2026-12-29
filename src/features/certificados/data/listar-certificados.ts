import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados, documentos, planesCertificados } from "@/db/schema";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import { resumenDiferencia } from "@/features/alcance/domain/alcance";
import { cambiaCobertura } from "@/features/alcance/domain/atrasados";
import { contextoCertificados } from "./contexto-certificados";
import { controlEnvio } from "../domain/control";
import { conClase } from "../domain/pendientes";
import { claveRevision } from "../domain/revision";
import { conIdDelProyecto, vigenciaFicha } from "../domain/ficha-maestra";

const columnasDocumento = {
  columns: { id: true, nombre: true, versionActualId: true, eliminadoEn: true },
  with: { versionActual: { columns: { mimeType: true, tamanoBytes: true } } },
} as const;

type DocumentoFila = { id: string; nombre: string; versionActualId: string | null; eliminadoEn: Date | null; versionActual: { mimeType: string; tamanoBytes: number } | null } | null;

/** Un documento que alguien quitó del expediente ya no es del certificado. */
const vigente = (d: DocumentoFila) => (d && !d.eliminadoEn && d.versionActual ? { id: d.id, versionId: d.versionActualId!, nombre: d.nombre, ...d.versionActual } : null);

/** El paquete del proyecto: el plan con su anexo y cada documento con el Word que dejó en el expediente. */
export async function listarCertificados(proyectoId: string) {
  const [filas, plan, archivos, cambios] = await Promise.all([
    db.query.certificados.findMany({
      where: eq(certificados.proyectoId, proyectoId),
      orderBy: [asc(certificados.ambito), asc(certificados.createdAt)],
      columns: { contenido: false },
      with: { documento: columnasDocumento },
    }),
    db.query.planesCertificados.findFirst({
      where: eq(planesCertificados.proyectoId, proyectoId),
      columns: { anexo: false },
      extras: { tieneAnexo: sql<boolean>`${planesCertificados.anexo} is not null`.as("tiene_anexo") },
      with: { anexo: columnasDocumento },
    }),
    db.select({ id: documentos.id, version: documentos.versionActualId }).from(documentos)
      .where(and(eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn))),
    listarCambiosAlcance(proyectoId),
  ]);
  const lista = filas.map(({ documento, ...c }) => ({ ...c, pendientes: conClase(c.pendientes), documento: vigente(documento) }));
  const salidas = new Set(filas.map(c => c.documentoId));
  const versiones = archivos.flatMap(d => d.version && !salidas.has(d.id) && d.id !== plan?.anexoDocumentoId ? [d.version] : []);
  const anexo = plan?.estado === "listo" && plan.tieneAnexo ? vigente(plan.anexo) : null;
  const vigencia = plan?.fichaMaestra ? vigenciaFicha(plan.fichaMaestra, versiones, anexo?.versionId ?? null) : null;
  const huella = plan?.fichaMaestra?.huellaInterna;
  const contexto = huella ? await contextoCertificados(proyectoId) : null;
  const desactualizado = !!vigencia?.desactualizado || (!!huella && huella !== contexto?.huellaInterna);
  if (plan?.fichaMaestra && contexto) plan.fichaMaestra = conIdDelProyecto(plan.fichaMaestra, contexto.proyecto.idMga);
  const hecho = plan?.finalizadoEn;
  const seleccion = plan?.fichaMaestra?.seleccion;
  const clave = seleccion && !seleccion.aprobadas ? null : claveRevision(lista);
  const revision = !desactualizado && plan?.revision?.clave === clave ? plan.revision : null;
  const completo = !!clave && !desactualizado && plan?.estado === "listo" && !!anexo;
  return {
    control: controlEnvio(lista, plan?.fichaMaestra ?? null, completo, revision),
    certificados: lista,
    desactualizado,
    alcance: {
      /** Los cambios confirmados después de preparar la propuesta: por qué quedó desactualizada. */
      cambios: desactualizado && hecho ? cambios.filter((c) => c.estado === "confirmado" && c.resueltoEn && c.resueltoEn > hecho && cambiaCobertura(c.diferencia)).map((c) => `${c.motivo} ${resumenDiferencia(c.diferencia)}`) : [],
      /** Si hay un cambio sin confirmar que dejaría vieja una propuesta hecha hoy. */
      porConfirmar: cambios.some((c) => c.estado === "pendiente" && cambiaCobertura(c.diferencia)),
    },
    /** Archivos nuevos o cambiados desde la planificación que no son fuente de la ficha ni del anexo. */
    cambiosExpediente: vigencia?.cambios ?? 0,
    clave,
    plan: plan ? { ...plan, anexo, revision } : null,
  };
}

export type PaqueteCertificados = Awaited<ReturnType<typeof listarCertificados>>;
export type CertificadoListado = PaqueteCertificados["certificados"][number];
export type PlanListado = NonNullable<PaqueteCertificados["plan"]>;
