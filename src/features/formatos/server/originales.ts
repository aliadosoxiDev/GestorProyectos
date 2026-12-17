import "server-only";
import { obtenerIndice } from "@/features/referencia/server/indice";
import type { DocumentoReferencia } from "@/features/referencia/server/referencia";
import { esOriginalDe, FORMATOS, type Formato, type IdFormato } from "../domain/catalogo";

type Subido = DocumentoReferencia & { subido: NonNullable<DocumentoReferencia["subido"]> };

/**
 * Los originales de los formatos que no están en el repositorio y el equipo
 * ya subió a la biblioteca desde la app, con texto extraído. Si hay varios, el
 * más reciente (el índice los trae del más antiguo al más reciente).
 */
export async function originalesSubidos(): Promise<Map<IdFormato, Subido>> {
  const { documentos } = await obtenerIndice();
  const originales = new Map<IdFormato, Subido>();
  for (const formato of Object.values(FORMATOS) as Formato[]) {
    const doc = documentos.findLast((d): d is Subido => esOriginalDe(formato, d));
    if (doc) originales.set(formato.id as IdFormato, doc);
  }
  return originales;
}
