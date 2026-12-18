import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados, planesCertificados, proyectos } from "@/db/schema";

const conArchivo = {
  columns: { nombre: true, eliminadoEn: true },
  with: { versionActual: { columns: { storagePath: true } } },
} as const;

type Documento = { nombre: string; eliminadoEn: Date | null; versionActual: { storagePath: string } | null } | null;

/** La ruta del archivo actual, o null si alguien quitó el documento del expediente. */
const vigente = (d: Documento) => (d && !d.eliminadoEn && d.versionActual ? { nombre: d.nombre, storagePath: d.versionActual.storagePath } : null);

/**
 * Los archivos del paquete que se envía a la entidad: el Word actual de cada
 * documento que el equipo no quitó y el anexo del plan, con la entidad y los
 * municipios del proyecto para saber quién firma. Null si el proyecto no existe.
 */
export async function archivosDelPaquete(proyectoId: string) {
  const [proyecto, filas, plan] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId), columns: { entidad: true, municipios: true } }),
    db.query.certificados.findMany({
      where: and(eq(certificados.proyectoId, proyectoId), eq(certificados.descartado, false)),
      columns: { tipo: true, ambito: true, createdAt: true },
      with: { documento: conArchivo },
    }),
    db.query.planesCertificados.findFirst({
      where: and(eq(planesCertificados.proyectoId, proyectoId), eq(planesCertificados.estado, "listo")),
      columns: { anexoDocumentoId: true },
      with: { anexo: conArchivo },
    }),
  ]);
  if (!proyecto) return null;
  const archivos = filas.flatMap(({ documento, ...c }) => {
    const archivo = vigente(documento);
    return archivo ? [{ tipo: c.tipo, ambito: c.ambito, creado: c.createdAt, storagePath: archivo.storagePath }] : [];
  });
  return { proyecto, archivos, anexo: plan ? vigente(plan.anexo) : null };
}
