import type { ActivoAlcance, CambioAlcance, ObservacionIdea, PerfilIdea } from "@/db/schema";
import { porMunicipio, totalesPorComponente, type TotalComponente } from "@/features/alcance/domain/alcance";
import { DATOS_DE_LA_VISITA } from "@/features/alcance/domain/atrasados";
import { normalizarNombre } from "@/features/expediente/domain/organizar-expediente";
import { cifrasEscritas } from "./cotejo-cifras";
import { digitos } from "./lectura-numeros";

/** Con este nombre la idea cita el alcance, como si fuera un archivo: así el cotejo de cifras lo reconoce. */
export const DOCUMENTO_ALCANCE = "Alcance confirmado por el equipo";

/** El alcance confirmado como lo usan el ideador, el validador y el cotejo de cifras. */
export type AlcanceIdea = {
  /** Lo que cubre el proyecto, en texto. Contra él se cotejan las cifras que lo citan. */
  texto: string;
  sedes: number;
  componentes: TotalComponente[];
  municipios: string[];
  municipiosQueSalieron: string[];
};

type Decision = Pick<CambioAlcance, "estado" | "diferencia">;

/** Lo que el equipo sacó y no volvió a entrar. */
function loQueSalio(municipios: readonly string[], componentes: readonly TotalComponente[], decisiones: readonly Decision[]) {
  const sinLosDeHoy = (nombres: string[], hoy: readonly string[]) => {
    const vigentes = new Set(hoy.map(normalizarNombre));
    return [...new Map(nombres.map((n) => [normalizarNombre(n), n]))].flatMap(([clave, n]) => (vigentes.has(clave) ? [] : [n]));
  };
  const diferencias = decisiones.flatMap((c) => (c.estado === "confirmado" ? [c.diferencia] : []));
  return {
    municipios: sinLosDeHoy(diferencias.flatMap((d) => [...(d.municipios?.antes ?? []), ...d.salen.map((a) => a.municipio)]), municipios),
    componentes: sinLosDeHoy(
      diferencias.flatMap((d) => d.cambian.flatMap((c) => c.campos.flatMap((x) => (x.despues === null && x.antes !== null && x.campo !== "Municipio" && !DATOS_DE_LA_VISITA.has(x.campo) ? [x.campo] : [])))),
      componentes.map((c) => c.nombre),
    ),
  };
}

const lineaComponente = (c: TotalComponente) => {
  const dudas = [c.sinCantidad > 0 && `${c.sinCantidad} sin cantidad`, c.porConfirmar > 0 && `${c.porConfirmar} por confirmar`].filter(Boolean).join(", ");
  return `${c.nombre}: ${c.cantidad} unidades en ${c.activos} sedes o activos${dudas ? ` (${dudas})` : ""}`;
};

/** Null si el equipo no ha confirmado ninguno. */
export function alcanceParaIdea(
  alcance: { activos: readonly ActivoAlcance[]; revision: number; municipios: readonly string[] },
  decisiones: readonly Decision[],
): AlcanceIdea | null {
  if (alcance.revision === 0) return null;
  const { activos } = alcance;
  const grupos = porMunicipio(activos);
  const municipios = [...new Map([...alcance.municipios, ...grupos.map((g) => g.municipio)].map((m) => [normalizarNombre(m), m])).values()];
  const componentes = totalesPorComponente(activos);
  const salio = loQueSalio(municipios, componentes, decisiones);
  const texto = [
    `Municipios: ${municipios.length} (${municipios.join(", ")}).`,
    activos.length > 0 && `Sedes o activos: ${activos.length}.`,
    ...componentes.map((c) => `- ${lineaComponente(c)}`),
    grupos.length > 0 && "Por municipio:",
    ...grupos.map((g) => `- ${g.municipio}: ${g.activos.length} sedes o activos. ${totalesPorComponente(g.activos).map(lineaComponente).join(". ")}`),
    salio.municipios.length > 0 && `Municipios que salieron: ${salio.municipios.join(", ")}.`,
    salio.componentes.length > 0 && `Componentes que salieron: ${salio.componentes.join(", ")}.`,
  ].filter(Boolean).join("\n");
  return { texto, sedes: activos.length, componentes, municipios, municipiosQueSalieron: salio.municipios };
}

const encabezado = (a: AlcanceIdea) => `=== ALCANCE VIGENTE, CONFIRMADO POR EL EQUIPO ===\n${a.texto}`;

/** El alcance para el ideador, con cómo usarlo. */
export const textoAlcanceIdeador = (a: AlcanceIdea) => `${encabezado(a)}

Cómo usarlo:
- Dice qué cubre el proyecto: municipios, sedes, componentes y cantidades. Manda sobre los documentos, la investigación y la idea anterior, que pueden traer un alcance viejo. Una diferencia con ellos no es una contradicción: usa la cifra de aquí y no la pongas en "vacios".
- La idea dice el total de sedes y el de cada componente. Cita esas cifras a una fuente con el documento "${DOCUMENTO_ALCANCE}", con ese nombre exacto.
- La población, el costo y los porcentajes de un documento viejo pueden contar sedes que ya no están. Recalcúlalos con las sedes de hoy. Si no se puede, dilo en "vacios".
- No incluyas los municipios ni los componentes que salieron.
- Si la idea anterior o el expediente traen otro componente que aquí no aparece, ni como vigente ni como que salió, no lo quites: el equipo puede no haberlo cargado todavía. Consérvalo con su fuente y sin lo de los municipios que salieron, y escribe en "vacios" que falta confirmarlo en la carpeta Alcance.`;

/** El alcance para el validador, con qué no debe observar. */
export const textoAlcanceValidador = (a: AlcanceIdea) => `${encabezado(a)}

Es una decisión del equipo y manda sobre los documentos. La fuente "${DOCUMENTO_ALCANCE}" existe y respalda sus cifras. No observes que un documento anterior traiga otras sedes, municipios o cantidades. Un componente que no aparece aquí, ni como que salió, está bien si la idea lo declara en "vacios" como por confirmar.`;

/** Los textos donde un municipio dice qué cubre el proyecto. En los demás se puede nombrar para contar que salió. */
const dondeCubre = (p: PerfilIdea) => [p.nombre, p.localizacion, p.objetivoGeneral, ...p.objetivosEspecificos];

/** Un texto con espacios a los lados, para buscar nombres completos. */
const plano = (texto: string) => ` ${normalizarNombre(texto)} `;

function municipiosDeMas(perfil: PerfilIdea, a: AlcanceIdea): string[] {
  // «Belén» no está de más si lo que dice es «Belén de Umbría», que sigue.
  const textos = dondeCubre(perfil).map((t) => [...a.municipios].sort((x, y) => y.length - x.length).reduce((queda, m) => queda.replaceAll(plano(m), "  |  "), plano(t)));
  return a.municipiosQueSalieron.filter((m) => textos.some((t) => t.includes(plano(m))));
}

/** Los totales que el equipo dio por ciertos y la idea no escribe. Los de un dígito no se buscan: aparecen en cualquier frase. */
function totalesQueFaltan(perfil: PerfilIdea, a: AlcanceIdea): string[] {
  const escritas = cifrasEscritas(perfil);
  const totales = [
    { cifra: a.sedes, texto: `${a.sedes} sedes o activos` },
    ...a.componentes.flatMap((c) => (c.sinCantidad === 0 && c.porConfirmar === 0 ? [{ cifra: c.cantidad, texto: `${c.cantidad} de ${c.nombre}` }] : [])),
  ];
  return totales.flatMap(({ cifra, texto }) => (digitos(String(cifra)).length > 1 && !escritas.has(String(cifra)) ? [texto] : []));
}

/**
 * Lo que la idea dice distinto del alcance. Lo revisa el código: recibir el
 * alcance no garantiza que el modelo lo use, y la versión nueva quita el aviso
 * de «Cambió el alcance».
 */
export function observacionesDeAlcance(perfil: PerfilIdea, alcance: AlcanceIdea | null): ObservacionIdea[] {
  if (!alcance) return [];
  const municipios = municipiosDeMas(perfil, alcance);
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
