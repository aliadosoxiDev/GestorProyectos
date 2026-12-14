import datos from "../../../contenido/divipola.json";

/**
 * Departamentos y municipios de Colombia según la DIVIPOLA del DANE
 * (datos.gov.co, conjunto gdxc-w37w). Incluye islas y áreas no
 * municipalizadas. Generado una vez desde el conjunto público, 2026-12-02.
 * Los datos están en `contenido/divipola.json` para que también los use `lib/`.
 *
 * Se guarda el nombre (no el código) porque así está la columna en la BD.
 */

export type Departamento = { codigo: string; nombre: string; municipios: readonly string[] };

export const DEPARTAMENTOS: readonly Departamento[] = datos;

export const NOMBRES_DEPARTAMENTOS = DEPARTAMENTOS.map((d) => d.nombre);

export function municipiosDe(departamento: string | null | undefined): readonly string[] {
  return DEPARTAMENTOS.find((d) => d.nombre === departamento)?.municipios ?? [];
}

const BOGOTA = "Bogotá, D.C.";

/**
 * Entidades territoriales que pueden ser beneficiarias según la ubicación: la
 * gobernación del departamento y, si el proyecto es de un solo municipio, su
 * alcaldía. Uno de varios municipios suele ir con la gobernación como
 * beneficiaria. Bogotá es distrito capital y no tiene gobernación.
 */
export function entidadesDe(departamento: string | null | undefined, municipios: readonly string[]): string[] {
  if (!departamento || !NOMBRES_DEPARTAMENTOS.includes(departamento)) return [];
  const entidades = departamento === BOGOTA ? [] : [`Gobernación de ${departamento}`];
  const [municipio] = municipios;
  if (municipios.length === 1 && municipio && municipiosDe(departamento).includes(municipio)) {
    entidades.push(municipio === BOGOTA ? `Alcaldía Mayor de ${BOGOTA}` : `Alcaldía de ${municipio}`);
  }
  return entidades;
}

/**
 * Cómo se lee la cobertura: el municipio, "N municipios" o "todos los
 * municipios" cuando se eligieron todos los del departamento.
 */
export function textoMunicipios(departamento: string | null | undefined, municipios: readonly string[]): string | null {
  if (municipios.length === 0) return null;
  if (municipios.length === 1) return municipios[0] ?? null;
  const total = municipiosDe(departamento).length;
  return total > 0 && municipios.length === total ? "Todos los municipios" : `${municipios.length} municipios`;
}
