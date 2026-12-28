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
  idMga?: string | null;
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

type Codigos = { bpin: string | null; idMga?: string | null };

/** El código con que el equipo reconoce el proyecto en listas: el BPIN o, mientras no lo tenga, el ID MGA. */
export function codigoProyecto(p: Codigos): { etiqueta: "BPIN" | "ID MGA"; valor: string } | null {
  if (p.bpin) return { etiqueta: "BPIN", valor: p.bpin };
  return p.idMga ? { etiqueta: "ID MGA", valor: p.idMga } : null;
}

/** El mismo código como texto de una línea. */
export function textoCodigo(p: Codigos): string {
  const codigo = codigoProyecto(p);
  return codigo ? `${codigo.etiqueta} ${codigo.valor}` : "Sin código MGA";
}

/** Sin ID MGA ni BPIN el nombre es tentativo: la MGA asigna el definitivo al registrar los objetivos. */
export const nombreTentativo = (p: Codigos) => !p.bpin && !p.idMga;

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
      ? `Proyecto: ${p.nombre} (nombre tentativo: aún sin ID MGA ni BPIN, la MGA asigna el definitivo)`
      : [`Proyecto: ${p.nombre}`, p.bpin && `Código BPIN: ${p.bpin}`, p.idMga && `ID MGA: ${p.idMga}`].filter(Boolean).join("\n"),
    ...(varios ? [] : [`Entidad territorial beneficiaria: ${p.entidad ?? "aún no definida"}`]),
    `Contribuyente que presenta con Aliados Oxi: ${p.contribuyente ?? "aún no definido"}`,
    ...(varios ? lineasTerritorios(p) : []),
    ...(!varios && p.departamento ? [`Departamento: ${p.departamento}`] : []),
    ...(!varios && p.municipios.length === 1 ? [`Municipio: ${p.municipios[0]}`] : []),
    ...(!varios && p.municipios.length > 1 ? [`Municipios (${p.municipios.length}): ${p.municipios.join(", ")}`] : []),
  ];
}
