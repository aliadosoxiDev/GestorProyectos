import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/** El texto de cada certificado del proyecto. El listado de la carpeta no lo trae porque es largo. */
export async function listarCertificadosRedactados(proyectoId: string) {
  return db
    .select({ id: certificados.id, contenido: certificados.contenido })
    .from(certificados)
    .where(eq(certificados.proyectoId, proyectoId))
    .orderBy(asc(certificados.ambito), asc(certificados.createdAt));
}
