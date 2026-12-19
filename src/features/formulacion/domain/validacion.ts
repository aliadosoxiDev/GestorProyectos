import type { DocumentoTecnico, ObservacionFormulacion, ValidacionFormulacion } from "@/db/schema";
import { CAPITULOS, GRUPOS, grupoDe, type Grupo, type IdGrupo } from "./capitulos";
import type { SalidaGrupo } from "../schemas";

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

/** Lo que el formulador puede corregir: las observaciones altas y medias que no son del modelo MGA. */
const serias = (validacion: ValidacionFormulacion) => validacion.observaciones.filter((o) => o.severidad !== "baja" && o.origen !== "modelo");

/**
 * Grupos que se vuelven a redactar: los que tienen un capítulo con
 * observaciones altas o medias, o todos si hay una observación general alta.
 * Si al corregir el planteamiento cambia el hilo (`cambiosDelHilo`), se suman
 * los demás.
 */
export function gruposACorregir(validacion: ValidacionFormulacion): Grupo[] {
  const ids = new Set<IdGrupo>();
  for (const o of serias(validacion)) {
    if (o.capitulo === "general" && o.severidad === "alta") return [...GRUPOS];
    const grupo = grupoDe(o.capitulo);
    if (grupo) ids.add(grupo.id);
  }
  return GRUPOS.filter((g) => ids.has(g.id));
}

/** Minúsculas y espacios juntos: una diferencia de formato no es otra historia. */
const normalizar = (valor: unknown) => JSON.stringify(valor ?? null).toLowerCase().replace(/\s+/g, " ");

/** Partes del planteamiento que los demás grupos reciben (ver `textoPlanteamiento`). */
const PARTES_DEL_HILO = {
  nombre: (s: SalidaGrupo) => s.nombreCorto?.trim(),
  duracion: (s: SalidaGrupo) => s.duracionMeses,
  "arbol-problemas": (s: SalidaGrupo) => s.arbolProblemas,
  "arbol-objetivos": (s: SalidaGrupo) => s.arbolObjetivos,
  objetivos: (s: SalidaGrupo) => s.capitulos.find((c) => c.id === "objetivos"),
} as const;

export type ParteDelHilo = keyof typeof PARTES_DEL_HILO;

/**
 * Lo que cambió el planteamiento corregido de lo que los demás grupos
 * recibieron de él: los árboles, el nombre corto, la duración o el capítulo de
 * objetivos. Si cambió algo, los demás se rehacen sobre el nuevo para no
 * contar otra historia (p. ej. la cadena de valor parte de los objetivos).
 * Vacío si el hilo sigue igual.
 */
export function cambiosDelHilo(nuevo: SalidaGrupo, previo: SalidaGrupo): ParteDelHilo[] {
  return (Object.keys(PARTES_DEL_HILO) as ParteDelHilo[]).filter(
    (parte) => normalizar(PARTES_DEL_HILO[parte](nuevo)) !== normalizar(PARTES_DEL_HILO[parte](previo)),
  );
}

/**
 * Las observaciones que le tocan a un grupo, como se las devuelve el validador
 * al formulador. `hiloCambiado` avisa a los demás grupos que el planteamiento
 * cambió y deben ajustarse a él.
 */
export function observacionesDelGrupo(validacion: ValidacionFormulacion, grupo: Grupo, { hiloCambiado = false } = {}): string {
  const propias = validacion.observaciones.filter(
    (o) => o.origen !== "modelo" && (o.capitulo === "general" || (grupo.capitulos as readonly string[]).includes(o.capitulo)),
  );
  const lineas = propias.map((o) => `- [${o.severidad}] ${o.capitulo}: ${o.detalle} Qué cambiar: ${o.sugerencia}`);
  if (propias.length === 0) lineas.push("No hay observaciones sobre estos capítulos.");

  if (grupo.id === GRUPOS[0].id) {
    lineas.push(
      "Los demás capítulos se escribieron sobre los árboles, el nombre corto, la duración y los objetivos: déjalos exactamente como están, salvo que una observación pida cambiarlos.",
    );
  } else if (hiloCambiado) {
    lineas.push(
      "Se corrigió el planteamiento: ajusta estos capítulos a lo que quedó en él (árboles, objetivos y duración) sin perder lo que estaba bien.",
    );
  }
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
