import type { DocumentoTecnico, ObservacionFormulacion, ValidacionFormulacion } from "@/db/schema";
import { CAPITULOS, CAPITULOS_HILO, GRUPOS, grupoDe, type Grupo, type IdGrupo } from "./capitulos";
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

const serias = (validacion: ValidacionFormulacion) => validacion.observaciones.filter((o) => o.severidad !== "baja");

/**
 * Si la corrección puede cambiar lo que los demás grupos recibieron del
 * planteamiento: una observación alta o media sobre el problema o los
 * objetivos, o una general alta.
 */
export function rehaceElHilo(validacion: ValidacionFormulacion): boolean {
  return serias(validacion).some(
    (o) => (o.capitulo === "general" && o.severidad === "alta") || (CAPITULOS_HILO as readonly string[]).includes(o.capitulo),
  );
}

/**
 * Grupos que se vuelven a redactar: los que tienen un capítulo con
 * observaciones altas o medias. Si se rehace el hilo (`rehaceElHilo`) van
 * todos, porque se escribieron sobre él. Una observación sobre la
 * introducción, la política o la justificación rehace solo el planteamiento.
 */
export function gruposACorregir(validacion: ValidacionFormulacion): Grupo[] {
  if (rehaceElHilo(validacion)) return [...GRUPOS];
  const ids = new Set<IdGrupo>();
  for (const o of serias(validacion)) {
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
  if (propias.length === 0) lineas.push("No hay observaciones sobre estos capítulos.");

  const hilo = rehaceElHilo(validacion);
  if (grupo.id === GRUPOS[0].id && !hilo) {
    lineas.push(
      "El problema, los objetivos, los árboles, el nombre corto y la duración se quedan como están, porque los demás capítulos se escribieron sobre ellos. Corrige solo lo observado.",
    );
  }
  if (grupo.id !== GRUPOS[0].id && hilo) {
    lineas.push(
      "Se corrigió el planteamiento: ajusta estos capítulos a lo que quedó en él (árboles, objetivos y duración) sin perder lo que estaba bien.",
    );
  }
  return `${validacion.resumen}\n${lineas.join("\n")}`;
}

/**
 * El planteamiento corregido sin tocar el hilo: los capítulos del hilo, los
 * árboles, el nombre corto y la duración vuelven a los de la versión anterior.
 * Se usa cuando solo se corrigió la introducción, la política o la
 * justificación y los demás grupos no se rehacen. El modelo vuelve a escribir
 * el grupo entero, así que no basta con pedírselo.
 */
export function conservarHilo(nuevo: SalidaGrupo, previo: SalidaGrupo): SalidaGrupo {
  const hilo = CAPITULOS_HILO as readonly string[];
  const anteriores = new Map(previo.capitulos.map((c) => [c.id, c]));
  return {
    capitulos: nuevo.capitulos.map((c) => (hilo.includes(c.id) ? (anteriores.get(c.id) ?? c) : c)),
    // Los vacíos no dicen de qué capítulo son: se juntan para no perder los del hilo.
    vacios: [...new Set([...previo.vacios, ...nuevo.vacios])],
    nombreCorto: previo.nombreCorto,
    duracionMeses: previo.duracionMeses,
    arbolProblemas: previo.arbolProblemas,
    arbolObjetivos: previo.arbolObjetivos,
  };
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
