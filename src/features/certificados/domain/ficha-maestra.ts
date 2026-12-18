import type { FichaMaestra } from "@/db/schema";
import type { SalidaPlan } from "../schemas";

export const camposMaestros = ["Nombre del proyecto", "ID MGA", "Entidad", "Municipios", "Beneficiarios", "Activos afectados", "Presupuesto", "Decretos", "Soportes"] as const;

type Documento = { nombre: string; versionId: string };

/** Solo se comparten valores con una fuente identificable. Los desacuerdos los resuelve el equipo. */
export function construirFicha(
  propuesta: SalidaPlan["ficha"],
  documentos: readonly Documento[],
  internas: readonly string[],
  filasAnexo: number | null,
  delAnexo: readonly string[] = [],
) {
  const avisos: string[] = [];
  const fichaMaestra: FichaMaestra = { datos: [], filasAnexo, versiones: documentos.map(d => d.versionId).sort(), fuentes: [] };
  for (const campo of camposMaestros) {
    const candidatos = propuesta.filter(d => d.campo === campo && d.valor.trim() && d.ubicacion.trim());
    if (candidatos.length !== 1) {
      avisos.push(candidatos.length ? `Hay varios valores para ${campo}. Confirma cuál corresponde.` : `Falta sustentar el dato de la ficha maestra “${campo}”.`);
      continue;
    }
    const dato = candidatos[0];
    const fuente = dato.fuente.trim();
    const archivos = documentos.filter(d => d.nombre === fuente);
    if (!internas.includes(fuente) && archivos.length !== 1) {
      avisos.push(`Revisa la fuente de ${campo}. No se pudo identificar “${fuente}” en el expediente.`);
      continue;
    }
    fichaMaestra.datos.push({ ...dato, fuente, versionId: archivos[0]?.versionId ?? null });
  }
  // Los libros de donde se copió el anexo también sostienen el paquete.
  const delPaquete = [...fichaMaestra.datos.flatMap(d => (d.versionId ? [d.versionId] : [])), ...documentos.filter(d => delAnexo.includes(d.nombre)).map(d => d.versionId)];
  fichaMaestra.fuentes = [...new Set(delPaquete)].sort();
  return { fichaMaestra, avisos };
}

/**
 * Si la ficha y el anexo siguen valiendo con el expediente de hoy. Solo los
 * invalida que cambie o se quite una de sus fuentes, o el anexo. Lo demás que
 * se suba o cambie se cuenta en `cambios`: Hugo lo lee al rehacer un
 * documento, pero no toca la ficha. Un plan anterior a `fuentes` exige que
 * sigan todas las versiones que había al planificar.
 */
export function vigenciaFicha(ficha: FichaMaestra, versiones: readonly string[], versionAnexo: string | null) {
  const actuales = new Set(versiones);
  const anteriores = new Set(ficha.versiones);
  const fuentes = ficha.fuentes ?? ficha.versiones;
  return {
    desactualizado: fuentes.some(v => !actuales.has(v)) || (ficha.versionAnexo ?? null) !== versionAnexo,
    cambios: versiones.filter(v => !anteriores.has(v)).length,
  };
}

/** Una fuente de la ficha o el anexo cambió después de planificar: reintentar no lo arregla. */
export class PaqueteDesactualizadoError extends Error {
  constructor() {
    super("Cambió una fuente de la ficha maestra o del anexo desde la planificación. Vuelve a redactar todo para actualizarlos.");
    this.name = "PaqueteDesactualizadoError";
  }
}
