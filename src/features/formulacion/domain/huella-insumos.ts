import { createHash } from "node:crypto";
import type { DocumentoExpediente } from "@/db/expediente";
import type { InsumosFormulacion } from "../data/obtener-insumos-formulacion";

/**
 * Los insumos que el equipo puede cambiar mientras corre una formulación. Las
 * indicaciones y el documento anterior son de la formulación misma y no cambian.
 */
export const PARTES_INSUMOS = {
  ficha: "la ficha del proyecto",
  expediente: "los documentos del expediente",
  idea: "la idea aprobada",
  evaluacion: "la evaluación aprobada",
  presupuesto: "el presupuesto o el cronograma",
  alcance: "el alcance del proyecto",
} as const;

export type ParteInsumos = keyof typeof PARTES_INSUMOS;
export type HuellasInsumos = Record<ParteInsumos, string>;

const sha256 = (valor: unknown) => createHash("sha256").update(JSON.stringify(valor ?? null)).digest("hex");

/**
 * Una huella por insumo, para fijar con qué versión se redacta toda una
 * corrida. Cada grupo de capítulos y cada validación vuelven a leer la base:
 * sin esto, un cambio a mitad de camino deja capítulos escritos con cifras
 * distintas.
 *
 * Los documentos entran por su archivo (ruta y tamaño) y no por el texto
 * extraído, porque el primer paso puede extraerlo y guardarlo sin que el
 * documento cambie.
 */
export function huellasInsumos(
  datos: Pick<InsumosFormulacion, "proyecto" | "idea" | "evaluacion" | "presupuesto" | "alcance"> & {
    documentos: readonly Pick<DocumentoExpediente, "id" | "nombre" | "mimeType" | "storagePath" | "tamanoBytes">[];
  },
): HuellasInsumos {
  const p = datos.proyecto;
  return {
    ficha: sha256([
      p.nombre,
      p.bpin,
      p.entidad,
      p.contribuyente,
      p.departamento,
      p.municipios,
      p.descripcion,
      p.modalidad,
      p.opcion,
      p.fase,
      p.lineaInversion,
      p.tipoIntervencion,
      p.tipologia,
      // Solo si los hay: con un departamento la huella no cambia.
      ...(p.otrosTerritorios?.length ? [p.otrosTerritorios] : []),
      ...(p.idMga ? [{ idMga: p.idMga }] : []),
    ]),
    expediente: sha256(datos.documentos.map((d) => [d.id, d.nombre, d.mimeType, d.storagePath, d.tamanoBytes])),
    idea: sha256(datos.idea),
    evaluacion: sha256(datos.evaluacion),
    presupuesto: sha256(datos.presupuesto),
    alcance: sha256(datos.alcance),
  };
}

/** Los insumos cuya huella ya no es la que se fijó al empezar. Una corrida de antes de que se guardara la de un insumo no la compara. */
export function insumosCambiados(fijadas: Partial<HuellasInsumos>, actuales: HuellasInsumos): ParteInsumos[] {
  return (Object.keys(PARTES_INSUMOS) as ParteInsumos[]).filter((k) => fijadas[k] !== undefined && fijadas[k] !== actuales[k]);
}

/** El aviso que ve el equipo cuando la formulación se detiene por un cambio. */
export function mensajeInsumosCambiados(partes: readonly ParteInsumos[]): string {
  const nombres = partes.map((k) => PARTES_INSUMOS[k]);
  const lista = nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}` : nombres[0];
  return `${nombres.length > 1 ? "cambiaron" : "cambió"} ${lista} mientras se redactaba. Para que todos los capítulos usen la misma versión, vuelve a formular.`;
}
