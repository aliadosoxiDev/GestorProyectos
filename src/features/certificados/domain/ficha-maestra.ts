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
) {
  const avisos: string[] = [];
  const fichaMaestra: FichaMaestra = { datos: [], filasAnexo, versiones: documentos.map(d => d.versionId).sort() };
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
  return { fichaMaestra, avisos };
}

export function mismasVersiones(ficha: FichaMaestra, versiones: string[]) {
  const actuales = [...versiones].sort();
  return actuales.length === ficha.versiones.length && actuales.every((v,i) => v === ficha.versiones[i]);
}
