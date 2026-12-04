import type { FaseProyecto, Modalidad, OpcionVinculacion } from "@/db/schema";
import { FASES } from "./fases";
import { MODALIDADES } from "./modalidades";
import { OPCIONES } from "./opciones-vinculacion";

/** Lo que elige el catálogo de requisitos de un proyecto: cada lista de la ART es de una modalidad, una opción y una fase. */
export type Catalogo = { modalidad: Modalidad; opcion: OpcionVinculacion; fase: FaseProyecto };
export type ClaveCatalogo = `${Modalidad}:${OpcionVinculacion}:${FaseProyecto}`;

export function claveCatalogo({ modalidad, opcion, fase }: Catalogo): ClaveCatalogo {
  return `${modalidad}:${opcion}:${fase}`;
}

/** Todas las combinaciones, en el orden en que se ofrecen. */
export const CATALOGOS: Catalogo[] = MODALIDADES.flatMap((modalidad) =>
  OPCIONES.flatMap((opcion) => FASES.map((fase) => ({ modalidad, opcion, fase }))),
);
