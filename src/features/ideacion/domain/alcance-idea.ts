import type { ObservacionIdea, PerfilIdea } from "@/db/schema";
import { coberturaEnTexto, coberturasMayores, municipiosDeMas, textoAlcanceConfirmado, totalesConfirmados, type AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { cifrasEscritas } from "./cotejo-cifras";
import type { CampoReparable, FallaForma } from "./forma";

/** El alcance para el ideador, con cómo usarlo. */
export const textoAlcanceIdeador = (a: AlcanceConfirmado) => `${textoAlcanceConfirmado(a)}

Cómo usarlo:
- Dice qué cubre el proyecto: municipios, sedes, componentes y cantidades. Manda sobre los documentos, la investigación y la idea anterior, que pueden traer un alcance viejo. Una diferencia con ellos no es una contradicción: usa la cifra de aquí y no la pongas en "vacios".
- La idea dice el total de sedes y el de cada componente. Cita esas cifras a una fuente con el documento "${DOCUMENTO_ALCANCE}", con ese nombre exacto.
- La población, el costo y los porcentajes de un documento viejo pueden contar sedes que ya no están. Recalcúlalos con las sedes de hoy. Si no se puede, dilo en "vacios".
- El nombre, la localización, el problema, las causas, los efectos, los objetivos y la población pasan tal cual al modelo MGA y al documento técnico, que los lee por primera vez quien evalúa el proyecto. Escríbelos como si el proyecto siempre hubiera cubierto lo de hoy: sin decir que el alcance cambió, sin escribir "alcance vigente", "alcance anterior" ni "carpeta Alcance", sin nombrar lo que salió y sin las cuentas con que lo descontaste. Un dato que se levantó sobre las sedes de antes y no se puede recalcular (los equipos que ya hay, el servicio de internet) no va en ellos: di la causa sin la cifra y deja el dato en "vacios". Tampoco la cantidad de un componente que falta por confirmar (cuántos muebles, puntos o docentes): el objetivo lo nombra sin cifra y la cantidad de los documentos queda en "vacios".
- No incluyas los municipios ni los componentes que salieron.
- Si la idea anterior o el expediente traen otro componente que aquí no aparece, ni como vigente ni como que salió, no lo quites: el equipo puede no haberlo cargado todavía. Consérvalo como parte del proyecto en la alternativa, las causas y los objetivos, con su fuente, sin cantidad y sin lo de los municipios que salieron, y escribe en "vacios" que falta confirmarlo en la carpeta Alcance. Por confirmar no quiere decir por fuera.`;

/** El alcance para el validador, con qué no debe observar. */
export const textoAlcanceValidador = (a: AlcanceConfirmado) => `${textoAlcanceConfirmado(a)}

Es una decisión del equipo y manda sobre los documentos. La fuente "${DOCUMENTO_ALCANCE}" existe y respalda sus cifras. No observes que un documento anterior traiga otras sedes, municipios o cantidades. Un componente que no aparece aquí, ni como que salió, está bien si la idea lo declara en "vacios" como por confirmar.`;

/** Los textos que el modelo MGA y el documento copian. En los demás se puede contar qué cambió. */
const TEXTOS_COPIADOS: { campo: CampoReparable; etiqueta: string; textos: (p: PerfilIdea) => string[] }[] = [
  { campo: "nombre", etiqueta: "El nombre", textos: (p) => [p.nombre] },
  { campo: "localizacion", etiqueta: "La localización", textos: (p) => [p.localizacion] },
  { campo: "problema", etiqueta: "El problema", textos: (p) => [p.problema] },
  { campo: "causas", etiqueta: "Las causas", textos: (p) => p.causas },
  { campo: "efectos", etiqueta: "Los efectos", textos: (p) => p.efectos },
  { campo: "objetivoGeneral", etiqueta: "El objetivo general", textos: (p) => [p.objetivoGeneral] },
  { campo: "objetivosEspecificos", etiqueta: "Los objetivos específicos", textos: (p) => p.objetivosEspecificos },
  { campo: "poblacion", etiqueta: "La población", textos: (p) => [p.poblacion.descripcion] },
];

/** Quien evalúa el proyecto no sabe que hubo otro alcance ni conoce la carpeta de la app. */
const HISTORIA = /alcance\s+(?:anterior|previo|vigente|actual|confirmado)|carpeta\s+(?:de(?:l)?\s+)?alcance/giu;

/**
 * Los textos copiados que cuentan un alcance anterior: una cobertura mayor que
 * la de hoy, un municipio que salió o la historia del cambio. Cada uno se
 * reescribe solo, con `repararForma`, sin gastar una ronda.
 */
export function fallasDeAlcance(perfil: PerfilIdea, alcance: AlcanceConfirmado | null): FallaForma[] {
  if (!alcance) return [];
  const hoy = [alcance.sedes > 0 && `${alcance.sedes} sedes o activos`, `${alcance.municipios.length} municipios`].filter(Boolean).join(" en ");
  return TEXTOS_COPIADOS.flatMap(({ campo, etiqueta, textos }) => {
    const lista = textos(perfil);
    const halladas = [...coberturasMayores(lista, alcance).map(coberturaEnTexto), ...municipiosDeMas(lista, alcance), ...new Set(lista.flatMap((t) => t.match(HISTORIA) ?? []).map((t) => t.toLowerCase()))];
    if (halladas.length === 0) return [];
    return [
      {
        campo,
        observacion: {
          aspecto: "alcance",
          severidad: "media",
          origen: "codigo",
          detalle: `${etiqueta}, campo ${campo}: hay texto de un alcance anterior o que cuenta su cambio (${halladas.join(", ")}).`,
          sugerencia: `Escríbelo como si el proyecto siempre hubiera cubierto ${hoy}, sin nombrar lo que salió ni decir que el alcance cambió. Lo que falte definir va «por confirmar», sin decir dónde se confirma. Quita de ahí las cifras que se contaron sobre las sedes de antes, también las de equipos o estudiantes, si no están ya recalculadas. Conserva lo demás, el mismo número de elementos y sus citas.`,
        },
      },
    ];
  });
}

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
  const totales = totalesQueFaltan(perfil, alcance);
  const observacion = (detalle: string, sugerencia: string): ObservacionIdea => ({ aspecto: "alcance", severidad: "media", detalle, sugerencia, origen: "codigo" });
  return [
    ...fallasDeAlcance(perfil, alcance).map((f) => f.observacion),
    ...(totales.length > 0
      ? [observacion(`La idea no dice estos totales del alcance confirmado: ${totales.join(", ")}.`, `Escribe esas cifras en la alternativa y cítalas a "${DOCUMENTO_ALCANCE}". Corrige las que vengan de un alcance anterior.`)]
      : []),
  ];
}
