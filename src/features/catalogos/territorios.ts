import type { TerritorioProyecto } from "@/db/schema";
import { textoMunicipios } from "./divipola";

/**
 * Los territorios de un proyecto. Casi todos cubren un departamento y lo
 * llevan en `departamento`, `municipios` y `entidad`. Los que cubren varios
 * guardan los demás en `otrosTerritorios`, cada uno con sus municipios y su
 * entidad beneficiaria.
 */
export type Cobertura = {
  departamento?: string | null;
  municipios: readonly string[];
  entidad?: string | null;
  otrosTerritorios?: readonly TerritorioProyecto[];
};

/** Todos los departamentos del proyecto, el principal primero. */
export function territoriosDe(p: Cobertura): TerritorioProyecto[] {
  const principal = p.departamento ? [{ departamento: p.departamento, municipios: [...p.municipios], entidad: p.entidad || null }] : [];
  return [...principal, ...(p.otrosTerritorios ?? [])];
}

export const cubreVariosDepartamentos = (p: Pick<Cobertura, "otrosTerritorios">) => (p.otrosTerritorios?.length ?? 0) > 0;

/** Los municipios de todos los departamentos del proyecto. */
export const municipiosDelProyecto = (p: Cobertura): string[] => [
  ...new Set([...p.municipios, ...(p.otrosTerritorios ?? []).flatMap((t) => t.municipios)]),
];

/** Dónde queda, en corto: "Pereira, Risaralda" o "Palestina (Caldas), Salento (Quindío)". */
export function textoCobertura(p: Cobertura): string {
  if (!cubreVariosDepartamentos(p)) {
    return [textoMunicipios(p.departamento, p.municipios), p.departamento].filter(Boolean).join(", ");
  }
  return territoriosDe(p)
    .map((t) => {
      const municipios = textoMunicipios(t.departamento, t.municipios);
      return municipios ? `${municipios} (${t.departamento})` : t.departamento;
    })
    .join(", ");
}

/** Las entidades beneficiarias. Con varios departamentos, cada una con el suyo. */
export function textoEntidades(p: Cobertura): string {
  if (!cubreVariosDepartamentos(p)) return p.entidad ?? "";
  return territoriosDe(p)
    .flatMap((t) => (t.entidad ? [`${t.entidad} (${t.departamento})`] : []))
    .join(", ");
}
