import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { requisitos } from "@/db/schema";
import type { Catalogo } from "@/features/proyectos/catalogo";

/** ¿Otro requisito de la misma lista ya usa el código? `excepto` deja fuera al que se edita. */
export async function codigoEnUso({ modalidad, opcion, fase }: Catalogo, codigo: string, excepto?: string) {
  const fila = await db.query.requisitos.findFirst({
    columns: { id: true },
    where: and(
      eq(requisitos.modalidad, modalidad),
      eq(requisitos.opcion, opcion),
      eq(requisitos.fase, fase),
      eq(requisitos.codigo, codigo),
      excepto ? ne(requisitos.id, excepto) : undefined,
    ),
  });
  return Boolean(fila);
}
