import { z } from "zod";
import { LINEAS_INVERSION } from "@/features/catalogos/lineas-inversion";

/** Tope de los criterios de una línea: van en el contexto de todos los agentes de sus proyectos. */
export const MAX_CARACTERES_CRITERIOS = 24_000;

export const lineaSchema = z.enum(LINEAS_INVERSION);

export const contenidoCriteriosSchema = z
  .string()
  .trim()
  .min(20, "Escribe al menos un criterio")
  .max(MAX_CARACTERES_CRITERIOS, `Máximo ${MAX_CARACTERES_CRITERIOS.toLocaleString("es-CO")} caracteres`);

export const aprenderSchema = z.object({
  documento: z.string().trim().min(1).max(200),
  linea: lineaSchema,
});

export const aprobarSchema = z.object({
  id: z.uuid(),
  contenido: contenidoCriteriosSchema,
});

export const editarSchema = z.object({
  linea: lineaSchema,
  revision: z.number().int().min(0),
  contenido: contenidoCriteriosSchema,
});

export function hrefCriterios(linea?: string) {
  return linea ? `/criterios/${linea}` : "/criterios";
}
