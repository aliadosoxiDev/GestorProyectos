import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, type Proyecto } from "@/db/schema";

/** Solo se toma la modalidad de una propuesta en revisión. El resto del perfil requiere aprobación. */
export async function modalidadCertificados(proyecto: Pick<Proyecto, "id" | "estado" | "modalidad">) {
  if (proyecto.modalidad || proyecto.estado !== "ideacion") return proyecto.modalidad;
  const idea = await db.query.ideaciones.findFirst({
    where: and(
      eq(ideaciones.proyectoId, proyecto.id),
      inArray(ideaciones.estado, ["esperando_revision", "aprobada"]),
      isNotNull(ideaciones.perfil),
    ),
    orderBy: [desc(ideaciones.createdAt)],
    columns: { perfil: true },
  });
  return idea?.perfil?.clasificacion?.modalidad ?? null;
}
