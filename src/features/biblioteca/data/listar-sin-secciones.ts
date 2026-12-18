import "server-only";
import { and, eq, inArray, isNotNull, notExists } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca, seccionesBiblioteca } from "@/db/schema";

/** Los documentos con texto que deberían leerse por secciones y no las tienen, con su texto. */
export async function listarSinSecciones(slugs: readonly string[]) {
  if (slugs.length === 0) return [];
  return db
    .select({ id: documentosBiblioteca.id, slug: documentosBiblioteca.slug, texto: documentosBiblioteca.texto })
    .from(documentosBiblioteca)
    .where(
      and(
        inArray(documentosBiblioteca.slug, [...slugs]),
        eq(documentosBiblioteca.estado, "texto"),
        isNotNull(documentosBiblioteca.texto),
        notExists(db.select().from(seccionesBiblioteca).where(eq(seccionesBiblioteca.documentoId, documentosBiblioteca.id))),
      ),
    );
}
