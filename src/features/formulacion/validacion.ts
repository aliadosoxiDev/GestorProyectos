import type { DocumentoTecnico, ObservacionFormulacion, ValidacionFormulacion } from "@/db/schema";
import { CAPITULOS, GRUPOS, grupoDe, type Grupo, type IdGrupo } from "./capitulos";
import type { SalidaGrupo } from "./schemas";

/**
 * Veces que el formulador puede redactar en una formulación: la primera y
 * una corrección de los capítulos observados. Si tampoco pasa, el documento
 * llega a la persona con las observaciones a la vista.
 */
export const MAX_RONDAS = 2;

/** El código decide si pasa, no el modelo: pasa si no hay observaciones de severidad alta. */
export function dictamen(salida: { resumen: string; observaciones: ObservacionFormulacion[] }): ValidacionFormulacion {
  return { ...salida, pasa: !salida.observaciones.some((o) => o.severidad === "alta") };
}

/**
 * Grupos que se vuelven a redactar: los que tienen un capítulo con
 * observaciones altas o medias. Una observación general alta los rehace todos.
 */
export function gruposACorregir(validacion: ValidacionFormulacion): Grupo[] {
  const serias = validacion.observaciones.filter((o) => o.severidad !== "baja");
  if (serias.some((o) => o.capitulo === "general" && o.severidad === "alta")) return [...GRUPOS];
  const ids = new Set<IdGrupo>();
  for (const o of serias) {
    const grupo = grupoDe(o.capitulo);
    if (grupo) ids.add(grupo.id);
  }
  return GRUPOS.filter((g) => ids.has(g.id));
}

/** Las observaciones que le tocan a un grupo, como se las devuelve el validador al formulador. */
export function observacionesDelGrupo(validacion: ValidacionFormulacion, grupo: Grupo): string {
  const propias = validacion.observaciones.filter(
    (o) => o.capitulo === "general" || (grupo.capitulos as readonly string[]).includes(o.capitulo),
  );
  const lineas = propias.map((o) => `- [${o.severidad}] ${o.capitulo}: ${o.detalle} Qué cambiar: ${o.sugerencia}`);
  return `${validacion.resumen}\n${lineas.join("\n")}`;
}

/**
 * Junta lo que redactó cada grupo en un solo documento, con los capítulos en
 * el orden de la plantilla. Los datos generales y los árboles salen del
 * primer grupo.
 */
export function armarDocumento(salidas: Partial<Record<IdGrupo, SalidaGrupo>>): DocumentoTecnico {
  const planteamiento = salidas.planteamiento;
  const capitulos = GRUPOS.flatMap((g) => salidas[g.id]?.capitulos ?? []);
  const porId = new Map(capitulos.map((c) => [c.id, c]));
  return {
    nombreCorto: planteamiento?.nombreCorto ?? "",
    duracionMeses: planteamiento?.duracionMeses ?? null,
    arbolProblemas: planteamiento?.arbolProblemas ?? null,
    arbolObjetivos: planteamiento?.arbolObjetivos ?? null,
    capitulos: CAPITULOS.flatMap((c) => {
      const capitulo = porId.get(c.id);
      return capitulo ? [capitulo] : [];
    }),
    vacios: [...new Set(GRUPOS.flatMap((g) => salidas[g.id]?.vacios ?? []))],
  };
}

/** Lo que redactó un grupo, sacado de un documento anterior, para que el formulador lo corrija. */
export function grupoDelDocumento(documento: DocumentoTecnico, grupo: Grupo): SalidaGrupo {
  const ids = grupo.capitulos as readonly string[];
  return {
    capitulos: documento.capitulos.filter((c) => ids.includes(c.id)),
    vacios: [],
    ...(grupo.id === GRUPOS[0].id && {
      nombreCorto: documento.nombreCorto,
      duracionMeses: documento.duracionMeses,
      ...(documento.arbolProblemas && { arbolProblemas: documento.arbolProblemas }),
      ...(documento.arbolObjetivos && { arbolObjetivos: documento.arbolObjetivos }),
    }),
  };
}
