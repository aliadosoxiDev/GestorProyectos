import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, type PerfilIdea, type ValidacionIdea } from "@/db/schema";

export type ConsumoIdeacion = {
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura: number;
  busquedasWeb: number;
};

/** La idea validada queda esperando la revisión humana. */
export async function guardarIdea({
  ideacionId,
  perfil,
  validacion,
  rondas,
  modelo,
  omitidos,
  consumo,
}: {
  ideacionId: string;
  perfil: PerfilIdea;
  validacion: ValidacionIdea;
  rondas: number;
  modelo: string;
  omitidos: string[];
  consumo: ConsumoIdeacion;
}) {
  await db
    .update(ideaciones)
    .set({
      estado: "esperando_revision",
      perfil,
      validacion,
      rondas,
      modelo,
      documentosOmitidos: omitidos,
      tokensEntrada: consumo.entrada,
      tokensSalida: consumo.salida,
      tokensCacheLectura: consumo.cacheLectura,
      tokensCacheEscritura: consumo.cacheEscritura,
      busquedasWeb: consumo.busquedasWeb,
    })
    .where(eq(ideaciones.id, ideacionId));
}
