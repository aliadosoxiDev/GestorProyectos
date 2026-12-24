import type { TerritorioProyecto } from "@/db/schema";
import { cubreVariosDepartamentos, territoriosDe } from "@/features/catalogos/territorios";

/**
 * Cómo se presenta un proyecto ante los modelos (chat y evaluador): nombre,
 * BPIN, beneficiario, contribuyente y cobertura. Un solo lugar para que todos
 * los prompts digan lo mismo.
 */

type Identidad = {
  nombre: string;
  bpin: string | null;
  /** Null solo en ideación. */
  entidad: string | null;
  contribuyente: string | null;
  departamento: string | null;
  municipios: readonly string[];
  otrosTerritorios?: readonly TerritorioProyecto[];
};

/** Lo que cabe en dos renglones de una tarjeta del tablero. */
export const MAX_NOMBRE_CORTO = 60;

/** Nombre para tarjetas y listas. Mientras Hugo no proponga el corto, el oficial. */
export const nombreVisible = (p: { nombre: string; nombreCorto: string | null }) => p.nombreCorto ?? p.nombre;

/** Sin BPIN el nombre es tentativo: la MGA asigna el definitivo al registrar los objetivos. */
export const nombreTentativo = (p: { bpin: string | null }) => !p.bpin;

/** La cobertura de un proyecto con varios departamentos: cada uno con sus municipios y su beneficiaria. */
export function lineasTerritorios(p: Pick<Identidad, "departamento" | "municipios" | "entidad" | "otrosTerritorios">): string[] {
  const territorios = territoriosDe(p);
  return [
    `Cubre ${territorios.length} departamentos, cada uno con su entidad beneficiaria:`,
    ...territorios.map(
      (t) => `- ${t.departamento}. Municipios: ${t.municipios.join(", ") || "sin precisar"}. Beneficiaria: ${t.entidad ?? "aún no definida"}`,
    ),
  ];
}

export function lineasIdentidad(p: Identidad): string[] {
  const varios = cubreVariosDepartamentos(p);
  return [
    nombreTentativo(p)
      ? `Proyecto: ${p.nombre} (nombre tentativo: aún sin BPIN, la MGA asigna el definitivo)`
      : `Proyecto: ${p.nombre}\nCódigo BPIN: ${p.bpin}`,
    ...(varios ? [] : [`Entidad territorial beneficiaria: ${p.entidad ?? "aún no definida"}`]),
    `Contribuyente que presenta con Aliados Oxi: ${p.contribuyente ?? "aún no definido"}`,
    ...(varios ? lineasTerritorios(p) : []),
    ...(!varios && p.departamento ? [`Departamento: ${p.departamento}`] : []),
    ...(!varios && p.municipios.length === 1 ? [`Municipio: ${p.municipios[0]}`] : []),
    ...(!varios && p.municipios.length > 1 ? [`Municipios (${p.municipios.length}): ${p.municipios.join(", ")}`] : []),
  ];
}
