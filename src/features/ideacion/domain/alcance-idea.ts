import type { ObservacionIdea, PerfilIdea } from "@/db/schema";
import { municipiosDeMas, textoAlcanceConfirmado, totalesConfirmados, type AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { cifrasEscritas } from "./cotejo-cifras";

/** El alcance para el ideador, con cómo usarlo. */
export const textoAlcanceIdeador = (a: AlcanceConfirmado) => `${textoAlcanceConfirmado(a)}

Cómo usarlo:
- Dice qué cubre el proyecto: municipios, sedes, componentes y cantidades. Manda sobre los documentos, la investigación y la idea anterior, que pueden traer un alcance viejo. Una diferencia con ellos no es una contradicción: usa la cifra de aquí y no la pongas en "vacios".
- La idea dice el total de sedes y el de cada componente. Cita esas cifras a una fuente con el documento "${DOCUMENTO_ALCANCE}", con ese nombre exacto.
- La población, el costo y los porcentajes de un documento viejo pueden contar sedes que ya no están. Recalcúlalos con las sedes de hoy. Si no se puede, dilo en "vacios".
- No incluyas los municipios ni los componentes que salieron.
- Si la idea anterior o el expediente traen otro componente que aquí no aparece, ni como vigente ni como que salió, no lo quites: el equipo puede no haberlo cargado todavía. Consérvalo con su fuente y sin lo de los municipios que salieron, y escribe en "vacios" que falta confirmarlo en la carpeta Alcance.`;

/** El alcance para el validador, con qué no debe observar. */
export const textoAlcanceValidador = (a: AlcanceConfirmado) => `${textoAlcanceConfirmado(a)}

Es una decisión del equipo y manda sobre los documentos. La fuente "${DOCUMENTO_ALCANCE}" existe y respalda sus cifras. No observes que un documento anterior traiga otras sedes, municipios o cantidades. Un componente que no aparece aquí, ni como que salió, está bien si la idea lo declara en "vacios" como por confirmar.`;

/** Los textos donde un municipio dice qué cubre el proyecto. En los demás se puede nombrar para contar que salió. */
const dondeCubre = (p: PerfilIdea) => [p.nombre, p.localizacion, p.objetivoGeneral, ...p.objetivosEspecificos];

/** Los totales que el equipo dio por ciertos y la idea no escribe. */
function totalesQueFaltan(perfil: PerfilIdea, a: AlcanceConfirmado): string[] {
  const escritas = cifrasEscritas(perfil);
  return totalesConfirmados(a).flatMap(({ cifra, texto }) => (escritas.has(String(cifra)) ? [] : [texto]));
}

/**
 * Lo que la idea dice distinto del alcance. Lo revisa el código: recibir el
 * alcance no garantiza que el modelo lo use, y la versión nueva quita el aviso
 * de «Cambió el alcance».
 */
export function observacionesDeAlcance(perfil: PerfilIdea, alcance: AlcanceConfirmado | null): ObservacionIdea[] {
  if (!alcance) return [];
  const municipios = municipiosDeMas(dondeCubre(perfil), alcance);
  const totales = totalesQueFaltan(perfil, alcance);
  const observacion = (detalle: string, sugerencia: string): ObservacionIdea => ({ aspecto: "alcance", severidad: "media", detalle, sugerencia, origen: "codigo" });
  return [
    ...(municipios.length > 0
      ? [observacion(`El nombre, la localización o los objetivos mencionan municipios que salieron del alcance: ${municipios.join(", ")}.`, "Quítalos de esos textos. Si deben volver al proyecto, el equipo lo confirma en la carpeta Alcance.")]
      : []),
    ...(totales.length > 0
      ? [observacion(`La idea no dice estos totales del alcance confirmado: ${totales.join(", ")}.`, `Escribe esas cifras en la alternativa y cítalas a "${DOCUMENTO_ALCANCE}". Corrige las que vengan de un alcance anterior.`)]
      : []),
  ];
}
