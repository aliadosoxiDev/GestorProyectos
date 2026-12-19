import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_FORMULACION_EN_PROCESO, formulaciones, type DatosDocumento, type DocumentoTecnico, type ValidacionFormulacion } from "@/db/schema";

export type ConsumoFormulacion = {
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura: number;
};

/**
 * El documento validado y compilado queda esperando la revisión humana.
 * Devuelve false si la formulación ya no estaba en proceso.
 */
export async function guardarFormulacion({
  formulacionId,
  documento,
  validacion,
  rondas,
  modelo,
  omitidos,
  pdfPath,
  datos,
  consumo,
}: {
  formulacionId: string;
  documento: DocumentoTecnico;
  validacion: ValidacionFormulacion;
  rondas: number;
  modelo: string;
  omitidos: string[];
  pdfPath: string;
  /** Con qué modelo y presupuesto se armó el PDF. */
  datos: DatosDocumento;
  consumo: ConsumoFormulacion;
}) {
  const guardadas = await db
    .update(formulaciones)
    .set({
      estado: "esperando_revision",
      documento,
      validacion,
      rondas,
      modelo,
      documentosOmitidos: omitidos,
      pdfPath,
      datos,
      tokensEntrada: consumo.entrada,
      tokensSalida: consumo.salida,
      tokensCacheLectura: consumo.cacheLectura,
      tokensCacheEscritura: consumo.cacheEscritura,
    })
    .where(and(eq(formulaciones.id, formulacionId), inArray(formulaciones.estado, [...ESTADOS_FORMULACION_EN_PROCESO])))
    .returning({ id: formulaciones.id });
  return guardadas.length > 0;
}
