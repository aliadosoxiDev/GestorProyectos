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
};

/** Sin BPIN el nombre es tentativo: la MGA asigna el definitivo al registrar los objetivos. */
export const nombreTentativo = (p: { bpin: string | null }) => !p.bpin;

export function lineasIdentidad(p: Identidad): string[] {
  return [
    nombreTentativo(p)
      ? `Proyecto: ${p.nombre} (nombre tentativo: aún sin BPIN, la MGA asigna el definitivo)`
      : `Proyecto: ${p.nombre}\nCódigo BPIN: ${p.bpin}`,
    `Entidad territorial beneficiaria: ${p.entidad ?? "aún no definida"}`,
    `Contribuyente que presenta con Aliados Oxi: ${p.contribuyente ?? "aún no definido"}`,
    ...(p.departamento ? [`Departamento: ${p.departamento}`] : []),
    ...(p.municipios.length === 1 ? [`Municipio: ${p.municipios[0]}`] : []),
    ...(p.municipios.length > 1 ? [`Municipios (${p.municipios.length}): ${p.municipios.join(", ")}`] : []),
  ];
}
