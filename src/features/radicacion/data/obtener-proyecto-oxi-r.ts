import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

export function obtenerProyectoOxiR(proyectoId: string) {
  return db.query.proyectos.findFirst({
    where: and(eq(proyectos.id, proyectoId), eq(proyectos.modalidad, "oxi_reconstruccion")),
    columns: { estado: true, departamento: true, municipios: true, otrosTerritorios: true },
  });
}
