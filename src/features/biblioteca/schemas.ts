import { z } from "zod";
import type { FaseProyecto, Modalidad, OpcionVinculacion } from "@/db/schema";
import { FASES } from "@/features/proyectos/fases";
import { MODALIDADES } from "@/features/proyectos/modalidades";
import { OPCIONES } from "@/features/proyectos/opciones-vinculacion";

/** Qué archivos se ven: sin un campo, no se filtra por él. */
export type FiltroBiblioteca = { modalidad?: Modalidad; opcion?: OpcionVinculacion; fase?: FaseProyecto };

/** Los filtros y el documento abierto, desde la URL. Un valor que no se reconoce se ignora. */
export const filtroBibliotecaSchema = z.object({
  modalidad: z.enum(MODALIDADES).optional().catch(undefined),
  opcion: z.enum(OPCIONES).optional().catch(undefined),
  fase: z.enum(FASES).optional().catch(undefined),
  doc: z.string().max(120).optional().catch(undefined),
});

export function hrefBiblioteca(filtro: FiltroBiblioteca, doc?: string | null) {
  const params = new URLSearchParams();
  for (const [clave, valor] of Object.entries({ ...filtro, doc })) if (valor) params.set(clave, valor);
  const query = params.toString();
  return query ? `/biblioteca?${query}` : "/biblioteca";
}
