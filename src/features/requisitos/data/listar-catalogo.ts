import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { requisitos } from "@/db/schema";
import type { Catalogo } from "@/features/catalogos/catalogo";

/** Los requisitos de una lista, activos e inactivos: primero los activos en el orden de la matriz. */
export async function listarCatalogo({ modalidad, opcion, fase }: Catalogo) {
  return db.query.requisitos.findMany({
    where: and(eq(requisitos.modalidad, modalidad), eq(requisitos.opcion, opcion), eq(requisitos.fase, fase)),
    columns: {
      id: true,
      codigo: true,
      nombre: true,
      descripcion: true,
      categoria: true,
      documento: true,
      responsable: true,
      obligatorio: true,
      exigibleDesde: true,
      verificaCon: true,
      exceptuable: true,
      comprobaciones: true,
      activo: true,
      orden: true,
    },
    orderBy: [desc(requisitos.activo), asc(requisitos.orden), asc(requisitos.codigo)],
  });
}
