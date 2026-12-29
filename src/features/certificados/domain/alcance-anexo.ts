import type { ActivoAlcance } from "@/db/schema";
import { porMunicipio, totalesPorComponente } from "@/features/alcance/domain/alcance";
import { claveEncabezado, codigoComparable, type Valor } from "@/lib/libros";
import type { SalidaPlan } from "../schemas";
import type { TablaAnexo } from "./anexo";

/** Lo que cubre el proyecto: los municipios de la ficha y, si el equipo lo confirmó, el alcance. */
export type Cobertura = { municipios: readonly string[]; alcance: readonly ActivoAlcance[] };

export const SIN_COBERTURA: Cobertura = { municipios: [], alcance: [] };

/** La fuente de la ficha maestra para lo que sale del alcance. */
export const FUENTE_ALCANCE = "Alcance del proyecto";

const MAX_EN_ERROR = 10;
const cifra = new Intl.NumberFormat("es-CO");

const porCodigo = (alcance: readonly ActivoAlcance[]) => new Map(alcance.map((a) => [codigoComparable(a.codigo), a]));

/** La columna con los códigos del alcance: la que más reconoce, porque una matriz trae también el de la institución. */
function columnaDelAlcance(filas: readonly (readonly Valor[])[], ancho: number, activos: ReadonlyMap<string, ActivoAlcance>): number {
  let mejor = { i: -1, hallados: 0 };
  for (let i = 0; i < ancho; i++) {
    const hallados = new Set(filas.map((f) => codigoComparable(f[i])).filter((c) => activos.has(c))).size;
    if (hallados > mejor.hallados) mejor = { i, hallados };
  }
  return mejor.i;
}

/**
 * Deja las filas de los activos que cubre el proyecto. Si al libro le falta
 * alguno es un error: el anexo diría menos sedes de las que confirmó el equipo.
 */
export function soloDelAlcance<F extends readonly Valor[]>(filas: readonly F[], posiciones: readonly number[], alcance: readonly ActivoAlcance[]): F[] | { error: string } {
  if (alcance.length === 0) return [...filas];
  const activos = porCodigo(alcance);
  const valores = filas.map((f) => posiciones.map((p) => f[p]));
  const col = columnaDelAlcance(valores, posiciones.length, activos);
  if (col < 0) return { error: "Ninguna columna del anexo trae los códigos del alcance que confirmó el equipo. Agrega la columna con el código de cada sede o activo, o usa otro libro." };
  const hallados = new Set(valores.map((v) => codigoComparable(v[col])));
  const faltan = [...activos].filter(([codigo]) => !hallados.has(codigo)).map(([, a]) => `${a.nombre} (${a.codigo})`);
  if (faltan.length > 0) {
    return { error: `Al libro le faltan ${faltan.length} de ${activos.size} sedes o activos del alcance: ${faltan.slice(0, MAX_EN_ERROR).join(", ")}${faltan.length > MAX_EN_ERROR ? ` y ${faltan.length - MAX_EN_ERROR} más` : ""}. Usa un libro que las tenga todas o corrige el alcance en su carpeta.` };
  }
  return filas.filter((_, i) => activos.has(codigoComparable(valores[i][col])));
}

/**
 * Una tabla de otro libro del expediente también queda con los activos del
 * alcance: un listado viejo trae sedes que ya salieron. Si el libro no va por
 * activo (un catálogo, un cuadro por municipio) queda igual.
 */
export function libroDelAlcance<F extends { columnas: readonly string[]; filas: readonly (readonly Valor[])[] }>(libro: F, alcance: readonly ActivoAlcance[]): { libro: F; fuera: number } {
  const igual = { libro, fuera: 0 };
  if (alcance.length === 0) return igual;
  const activos = porCodigo(alcance);
  const col = columnaDelAlcance(libro.filas, libro.columnas.length, activos);
  if (col < 0) return igual;
  const codigos = new Set(libro.filas.map((f) => codigoComparable(f[col])).filter(Boolean));
  const hallados = [...codigos].filter((c) => activos.has(c)).length;
  // Una coincidencia suelta (un consecutivo igual a un código corto) no dice que el libro vaya por activo.
  if (hallados * 2 < Math.min(codigos.size, activos.size)) return igual;
  const filas = libro.filas.filter((f) => activos.has(codigoComparable(f[col])));
  return { libro: { ...libro, filas }, fuera: libro.filas.length - filas.length };
}

/** Los componentes del alcance, que son columnas del anexo con su cantidad. */
export const columnasDelAlcance = (alcance: readonly ActivoAlcance[]) => totalesPorComponente(alcance).map((t) => t.nombre);

/**
 * Agrega una columna por componente con la cantidad que confirmó el equipo. Si
 * el libro ya traía una con ese título, vale la del alcance.
 */
export function conComponentes(tabla: TablaAnexo, alcance: readonly ActivoAlcance[], conEntidad: boolean): TablaAnexo {
  const componentes = columnasDelAlcance(alcance);
  if (componentes.length === 0) return tabla;
  const activos = porCodigo(alcance);
  const col = columnaDelAlcance(tabla.filas.map((f) => f.slice(1)), tabla.columnas.length - 1, activos) + 1;
  const claves = new Set(componentes.map(claveEncabezado));
  const quedan = tabla.columnas.flatMap((c, i) => (i > 0 && i !== col && claves.has(claveEncabezado(c)) ? [] : [i]));
  const ultima = conEntidad ? quedan.pop() : undefined;
  const orden = <T,>(fila: readonly T[], nuevas: readonly T[]) => [...quedan.map((i) => fila[i]), ...nuevas, ...(ultima === undefined ? [] : [fila[ultima]])];
  const cantidad = (a: ActivoAlcance | undefined, componente: string) => {
    const c = a?.componentes.find((x) => claveEncabezado(x.nombre) === claveEncabezado(componente));
    return c ? (c.cantidad ?? "Cantidad por confirmar") : null;
  };
  return {
    ...tabla,
    columnas: orden(tabla.columnas, componentes),
    filas: tabla.filas.map((f) => orden(f, componentes.map((c) => cantidad(activos.get(codigoComparable(f[col])), c)))),
  };
}

/** "175 sedes en 11 municipios. Portátiles: 694 en 138". */
export function resumenCobertura(alcance: readonly ActivoAlcance[], unidad = "sedes o activos"): string {
  const municipios = porMunicipio(alcance).length;
  const componentes = totalesPorComponente(alcance).map((t) => `${t.nombre}: ${t.cantidad > 0 ? `${cifra.format(t.cantidad)} en ` : ""}${cifra.format(t.activos)}${t.porConfirmar + t.sinCantidad > 0 ? ", con cantidades por confirmar" : ""}`);
  return [`${cifra.format(alcance.length)} ${unidad} en ${municipios} ${municipios === 1 ? "municipio" : "municipios"}`, ...componentes].join(". ");
}

/** Lo que se le dice a quien prepara o redacta. Vacío si el equipo no ha confirmado un alcance. */
export function textoCobertura(alcance: readonly ActivoAlcance[]): string {
  if (alcance.length === 0) return "";
  return `=== ALCANCE CONFIRMADO POR EL EQUIPO ===
${resumenCobertura(alcance)}.
- Dice qué cubre el proyecto y manda sobre la ficha, la idea, el presupuesto y los documentos. Si traen otra cifra de sedes o de equipos, usa la del alcance.
- El código ya dejó en el anexo solo esos activos y le agregó una columna por componente con su cantidad. No uses filtro en el anexo ni copies cantidades de otros libros: las tablas de sedes y equipos se arman sobre el anexo. Para contar las sedes que reciben un componente usa contarSi sobre su columna con el valor "(con dato)".
- Es una decisión tomada, no una duda. Que la ficha o un documento traigan otras sedes, municipios o cantidades no es un pendiente: no pidas confirmar por qué salieron ni si vuelven.
- El anexo solo tiene las sedes que reciben lo que está aquí. Si el proyecto entrega algo más a otras sedes (por ejemplo, conectividad) y no aparece, ese sí es el primer pendiente: hay que cargarlo en la carpeta Alcance antes de firmar, porque sus sedes no están en el anexo.
- Si las indicaciones del equipo piden otras sedes o cantidades, no las cambies en el documento: ponlo como pendiente. El alcance se corrige en su carpeta.`;
}

/** Con un alcance confirmado, los activos afectados y los municipios de la ficha maestra no dependen de lo que haya leído Hugo. */
export function fichaConAlcance(ficha: SalidaPlan["ficha"], { municipios, alcance }: Cobertura, unidad: string): SalidaPlan["ficha"] {
  if (alcance.length === 0) return ficha;
  const fijos: SalidaPlan["ficha"] = municipios.length > 0 ? [{ campo: "Municipios", valor: municipios.join(", "), fuente: "Ficha del proyecto", ubicacion: "Municipios" }] : [];
  return [...ficha.filter((d) => d.campo !== "Activos afectados" && (d.campo !== "Municipios" || fijos.length === 0)), ...fijos, { campo: "Activos afectados", valor: resumenCobertura(alcance, unidad), fuente: FUENTE_ALCANCE, ubicacion: "Carpeta Alcance" }];
}
