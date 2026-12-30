import type { ActivoAlcance, CambioAlcance } from "@/db/schema";
import { normalizarNombre } from "@/features/expediente/domain/organizar-expediente";
import { porMunicipio, totalesPorComponente, type TotalComponente } from "./alcance";
import { DATOS_DE_LA_VISITA } from "./atrasados";

/** El alcance confirmado como lo leen los agentes que escriben y revisan los documentos del proyecto. */
export type AlcanceConfirmado = {
  /** Lo que cubre el proyecto, en texto. Contra él se cotejan las cifras que lo citan. */
  texto: string;
  sedes: number;
  componentes: TotalComponente[];
  municipios: string[];
  municipiosQueSalieron: string[];
  /** Sedes que salieron de municipios que siguen. Las de un municipio que salió van con él. */
  sedesQueSalieron: string[];
};

type Decision = Pick<CambioAlcance, "estado" | "diferencia">;

/** Lo que el equipo sacó y no volvió a entrar. */
function loQueSalio(activos: readonly ActivoAlcance[], municipios: readonly string[], componentes: readonly TotalComponente[], decisiones: readonly Decision[]) {
  const sinLosDeHoy = (nombres: string[], hoy: readonly string[]) => {
    const vigentes = new Set(hoy.map(normalizarNombre));
    return [...new Map(nombres.map((n) => [normalizarNombre(n), n]))].flatMap(([clave, n]) => (vigentes.has(clave) ? [] : [n]));
  };
  const diferencias = decisiones.flatMap((c) => (c.estado === "confirmado" ? [c.diferencia] : []));
  const codigos = new Set(activos.map((a) => a.codigo));
  const siguen = new Set(municipios.map(normalizarNombre));
  const sedes = new Map(diferencias.flatMap((d) => d.salen).filter((a) => !codigos.has(a.codigo) && siguen.has(normalizarNombre(a.municipio))).map((a) => [a.codigo, `${a.nombre}, ${a.municipio} (${a.codigo})`]));
  return {
    sedes: [...sedes.values()].sort((a, b) => a.localeCompare(b, "es")),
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
export function alcanceConfirmado(
  alcance: { activos: readonly ActivoAlcance[]; revision: number; municipios: readonly string[] },
  decisiones: readonly Decision[],
): AlcanceConfirmado | null {
  if (alcance.revision === 0) return null;
  const { activos } = alcance;
  const grupos = porMunicipio(activos);
  const municipios = [...new Map([...alcance.municipios, ...grupos.map((g) => g.municipio)].map((m) => [normalizarNombre(m), m])).values()];
  const componentes = totalesPorComponente(activos);
  const salio = loQueSalio(activos, municipios, componentes, decisiones);
  const texto = [
    `Municipios: ${municipios.length} (${municipios.join(", ")}).`,
    activos.length > 0 && `Sedes o activos: ${activos.length}.`,
    ...componentes.map((c) => `- ${lineaComponente(c)}`),
    grupos.length > 0 && "Por municipio:",
    ...grupos.map((g) => `- ${g.municipio}: ${g.activos.length} sedes o activos. ${totalesPorComponente(g.activos).map(lineaComponente).join(". ")}`),
    salio.municipios.length > 0 && `Municipios que salieron: ${salio.municipios.join(", ")}.`,
    salio.componentes.length > 0 && `Componentes que salieron: ${salio.componentes.join(", ")}.`,
  ].filter(Boolean).join("\n");
  return { texto, sedes: activos.length, componentes, municipios, municipiosQueSalieron: salio.municipios, sedesQueSalieron: salio.sedes };
}

/** Un texto con espacios a los lados, para buscar nombres completos. */
const plano = (texto: string) => ` ${normalizarNombre(texto)} `;

/** Los municipios que salieron y que nombra alguno de los textos. */
export function municipiosDeMas(textos: readonly string[], a: Pick<AlcanceConfirmado, "municipios" | "municipiosQueSalieron">): string[] {
  // «Belén» no está de más si lo que dice es «Belén de Umbría», que sigue.
  const planos = textos.map((t) => [...a.municipios].sort((x, y) => y.length - x.length).reduce((queda, m) => queda.replaceAll(plano(m), "  |  "), plano(t)));
  return a.municipiosQueSalieron.filter((m) => planos.some((t) => t.includes(plano(m))));
}

/** Cuántas sedes o municipios dice un texto que hay, como «306 sedes». */
export type Cobertura = { cifra: number; de: "sedes" | "municipios" };

const COBERTURA = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)\s+(sedes|municipios)(?!\p{L})/giu;

export const coberturas = (texto: string): Cobertura[] =>
  [...texto.matchAll(COBERTURA)].map(([, n, de]) => ({ cifra: Number(n.replaceAll(".", "")), de: de.toLowerCase() as Cobertura["de"] }));

export const coberturaEnTexto = ({ cifra, de }: Cobertura) => `${cifra.toLocaleString("es-CO")} ${de}`;

/** Las que superan las de hoy: son de un alcance anterior. Una menor puede ser parte del total. */
export function coberturasMayores(textos: readonly string[], a: Pick<AlcanceConfirmado, "sedes" | "municipios">): Cobertura[] {
  const hoy = { sedes: a.sedes, municipios: a.municipios.length };
  const viejas = textos.flatMap(coberturas).filter(({ cifra, de }) => hoy[de] > 0 && cifra > hoy[de]);
  return [...new Map(viejas.map((c) => [coberturaEnTexto(c), c])).values()];
}

/** Los totales que el equipo dio por ciertos, con su frase. Los de un dígito no se exigen: aparecen en cualquier texto. */
export function totalesConfirmados(a: AlcanceConfirmado): { cifra: number; texto: string }[] {
  return [
    { cifra: a.sedes, texto: `${a.sedes} sedes o activos` },
    ...a.componentes.flatMap((c) => (c.sinCantidad === 0 && c.porConfirmar === 0 ? [{ cifra: c.cantidad, texto: `${c.cantidad} de ${c.nombre}` }] : [])),
  ].filter((t) => t.cifra > 9);
}

/** El encabezado y el contenido del alcance, igual para todos los agentes. */
export const textoAlcanceConfirmado = (a: AlcanceConfirmado) => `=== ALCANCE VIGENTE, CONFIRMADO POR EL EQUIPO ===\n${a.texto}`;
