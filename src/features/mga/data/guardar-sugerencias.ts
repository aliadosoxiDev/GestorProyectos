import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { textosDocumento, type SugerenciaMga } from "@/db/schema/textos-documento";

export async function guardarSugerencias(versionId: string, huella: string | null, sugerencias: SugerenciaMga[]) {
  await db.update(textosDocumento).set({ sugerenciasMga: sugerencias }).where(and(
    eq(textosDocumento.versionId, versionId),
    huella === null ? isNull(textosDocumento.huella) : eq(textosDocumento.huella, huella),
  ));
}
