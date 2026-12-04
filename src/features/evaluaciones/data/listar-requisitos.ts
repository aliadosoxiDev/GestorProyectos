import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { requisitos } from "@/db/schema";

/**
 * Todos los catálogos activos, con la modalidad, la opción y la fase de cada
 * requisito, en el orden de la matriz. Una sola consulta para los paneles del
 * asistente, que muestra el del catálogo elegido.
 */
export async function listarRequisitos() {
  return db.query.requisitos.findMany({
    where: eq(requisitos.activo, true),
    columns: {
      id: true,
      modalidad: true,
      opcion: true,
      fase: true,
      codigo: true,
      nombre: true,
      categoria: true,
      obligatorio: true,
      responsable: true,
    },
    orderBy: [asc(requisitos.orden), asc(requisitos.codigo)],
  });
}
