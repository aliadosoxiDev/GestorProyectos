import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_IDEACION_TRABAJANDO, ideaciones, type CalculoIdea, type PerfilIdea, type ValidacionIdea } from "@/db/schema";

export type ConsumoIdeacion = {
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura: number;
  busquedasWeb: number;
};

/**
 * La idea validada queda esperando la revisión humana. Devuelve false si la
 * ideación ya no está trabajando (se canceló o se dio por vencida).
 */
export async function guardarIdea({
  ideacionId,
  perfil,
  validacion,
  calculos,
  rondas,
  modelo,
  omitidos,
  consumo,
}: {
  ideacionId: string;
  perfil: PerfilIdea;
  /** El dictamen de este mismo `perfil`. */
  validacion: ValidacionIdea;
  calculos: CalculoIdea[];
  rondas: number;
  modelo: string;
  omitidos: string[];
  consumo: ConsumoIdeacion;
}) {
  const guardadas = await db
    .update(ideaciones)
    .set({
      estado: "esperando_revision",
      perfil,
      validacion,
      perfilValidado: perfil,
      calculos,
      rondas,
      modelo,
      documentosOmitidos: omitidos,
      tokensEntrada: consumo.entrada,
      tokensSalida: consumo.salida,
      tokensCacheLectura: consumo.cacheLectura,
      tokensCacheEscritura: consumo.cacheEscritura,
      busquedasWeb: consumo.busquedasWeb,
    })
    .where(and(eq(ideaciones.id, ideacionId), inArray(ideaciones.estado, [...ESTADOS_IDEACION_TRABAJANDO])))
    .returning({ id: ideaciones.id });
  return guardadas.length > 0;
}
