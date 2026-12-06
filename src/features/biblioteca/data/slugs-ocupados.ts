import "server-only";
import { eq, like, or } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Slugs de la base que son `base` o `base-<n>`, para elegir uno libre. */
export async function slugsOcupados(base: string): Promise<string[]> {
  const filas = await db
    .select({ slug: documentosBiblioteca.slug })
    .from(documentosBiblioteca)
    .where(or(eq(documentosBiblioteca.slug, base), like(documentosBiblioteca.slug, `${base}-%`)));
  return filas.map((f) => f.slug);
}
