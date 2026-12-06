import type { FaseProyecto, Modalidad, OpcionVinculacion } from "@/db/schema";
import type { Catalogo } from "./catalogo";

type ConClasificacion = { modalidad: Modalidad | null; opcion: OpcionVinculacion | null; fase: FaseProyecto | null };

/**
 * El catálogo de requisitos del proyecto. Null mientras no tenga clasificación
 * normativa, lo que solo pasa en ideación: sin catálogo no hay qué evaluar.
 */
export function catalogoDe(p: ConClasificacion): Catalogo | null {
  return p.modalidad && p.opcion && p.fase ? { modalidad: p.modalidad, opcion: p.opcion, fase: p.fase } : null;
}
