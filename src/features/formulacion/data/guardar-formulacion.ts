import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones, type DocumentoTecnico, type ValidacionFormulacion } from "@/db/schema";

export type ConsumoFormulacion = {
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura: number;
};

/** El documento validado y compilado queda esperando la revisión humana. */
export async function guardarFormulacion({
  formulacionId,
  documento,
  validacion,
  rondas,
  modelo,
  omitidos,
  pdfPath,
  consumo,
}: {
  formulacionId: string;
  documento: DocumentoTecnico;
  validacion: ValidacionFormulacion;
  rondas: number;
  modelo: string;
  omitidos: string[];
  pdfPath: string;
  consumo: ConsumoFormulacion;
}) {
  await db
    .update(formulaciones)
    .set({
      estado: "esperando_revision",
      documento,
      validacion,
      rondas,
      modelo,
      documentosOmitidos: omitidos,
      pdfPath,
      tokensEntrada: consumo.entrada,
      tokensSalida: consumo.salida,
      tokensCacheLectura: consumo.cacheLectura,
      tokensCacheEscritura: consumo.cacheEscritura,
    })
    .where(eq(formulaciones.id, formulacionId));
}
