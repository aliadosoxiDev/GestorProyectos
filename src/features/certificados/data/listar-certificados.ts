import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados, planesCertificados } from "@/db/schema";

const columnasDocumento = {
  columns: { id: true, nombre: true, eliminadoEn: true },
  with: { versionActual: { columns: { mimeType: true, tamanoBytes: true } } },
} as const;

type DocumentoFila = { id: string; nombre: string; eliminadoEn: Date | null; versionActual: { mimeType: string; tamanoBytes: number } | null } | null;

/** Un documento que alguien quitó del expediente ya no es del certificado. */
const vigente = (d: DocumentoFila) => (d && !d.eliminadoEn && d.versionActual ? { id: d.id, nombre: d.nombre, ...d.versionActual } : null);

/** El paquete del proyecto: el plan con su anexo y cada documento con el Word que dejó en el expediente. */
export async function listarCertificados(proyectoId: string) {
  const [filas, plan] = await Promise.all([
    db.query.certificados.findMany({
      where: eq(certificados.proyectoId, proyectoId),
      orderBy: [asc(certificados.ambito), asc(certificados.createdAt)],
      columns: { contenido: false },
      with: { documento: columnasDocumento },
    }),
    db.query.planesCertificados.findFirst({
      where: eq(planesCertificados.proyectoId, proyectoId),
      columns: { anexo: false },
      with: { anexo: columnasDocumento },
    }),
  ]);
  return {
    certificados: filas.map(({ documento, ...c }) => ({ ...c, documento: vigente(documento) })),
    plan: plan ? { ...plan, anexo: vigente(plan.anexo) } : null,
  };
}

export type PaqueteCertificados = Awaited<ReturnType<typeof listarCertificados>>;
export type CertificadoListado = PaqueteCertificados["certificados"][number];
export type PlanListado = NonNullable<PaqueteCertificados["plan"]>;
