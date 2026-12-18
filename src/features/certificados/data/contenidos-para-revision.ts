import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

export async function contenidosParaRevision(proyectoId: string, versiones: string[]) {
  return db.select({tipo: certificados.tipo, ambito: certificados.ambito, contenido: certificados.contenido, fuentes: certificados.fuentes})
    .from(certificados).where(and(eq(certificados.proyectoId, proyectoId), inArray(certificados.versionGeneradaId, versiones)));
}
