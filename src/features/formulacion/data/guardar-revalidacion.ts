import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones, type ValidacionFormulacion } from "@/db/schema";
import type { ConsumoFormulacion } from "./guardar-formulacion";

/**
 * Publica una sola vez por edición, aunque lleguen dos eventos o se reintente el PDF.
 * Sin consumo ni omitidos es un dictamen reutilizado: no suma tokens ni toca los omitidos.
 */
export async function guardarRevalidacion({
  formulacionId, edicion, validacion, usage, omitidos,
}: {
  formulacionId: string;
  edicion: number;
  validacion: ValidacionFormulacion;
  usage?: ConsumoFormulacion;
  omitidos?: string[];
}) {
  const [fila] = await db.update(formulaciones).set({
    validacion: { ...validacion, edicion },
    errorPdf: null,
    ...(omitidos && { documentosOmitidos: omitidos }),
    ...(usage && {
      tokensEntrada: sql`${formulaciones.tokensEntrada} + ${usage.entrada}`,
      tokensSalida: sql`${formulaciones.tokensSalida} + ${usage.salida}`,
      tokensCacheLectura: sql`${formulaciones.tokensCacheLectura} + ${usage.cacheLectura}`,
      tokensCacheEscritura: sql`${formulaciones.tokensCacheEscritura} + ${usage.cacheEscritura}`,
    }),
  }).where(and(
    eq(formulaciones.id, formulacionId),
    eq(formulaciones.estado, "esperando_revision"),
    eq(formulaciones.edicionesDocumento, edicion),
    sql`(${formulaciones.validacion}->>'edicion') is distinct from ${String(edicion)}`,
  )).returning({ id: formulaciones.id });
  return !!fila;
}
