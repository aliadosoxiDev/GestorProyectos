import type { ActivoAlcance, ComponenteActivo } from "@/db/schema";
import { claveEncabezado, fuenteDeLibro, valorClave, type Hoja, type Valor } from "@/lib/libros";

/** Qué columna del libro es cada dato. Lo dice el modelo. Las filas las lee el código. */
export type LecturaLibro = {
  hoja: string | null;
  /**
   * completo: el libro trae todas las sedes del proyecto y las que falten salen.
   * agregar: suma sedes nuevas y actualiza las que ya están. actualizar: solo
   * toca las que ya están.
   */
  modo: "completo" | "agregar" | "actualizar";
  columnas: { codigo: string; nombre: string | null; municipio: string | null; grupo: string | null; concepto: string | null; soporte: string | null };
  /** El nombre del componente es fijo o sale de una columna ("Tipo de equipo"). Sin columna de cantidad, cuenta como recibido sin cantidad. */
  componentes: { nombre: string | null; columnaNombre: string | null; columnaCantidad: string | null; porConfirmar: boolean }[];
  /** Solo entran las filas con uno de estos valores. */
  filtro: { columna: string; valores: string[] }[];
};

const MAX_EN_AVISO = 8;
const lista = (v: readonly string[]) => `${v.slice(0, MAX_EN_AVISO).join(", ")}${v.length > MAX_EN_AVISO ? ` y ${v.length - MAX_EN_AVISO} más` : ""}`;

const texto = (v: Valor) => {
  const t = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
};

/** Una cantidad de la hoja. Null si la celda está vacía y NaN si no es un número: "1.600" es mil seiscientos. */
function numero(v: Valor): number | null {
  if (typeof v === "number") return v;
  const t = texto(v);
  if (t === null || t === "-") return null;
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replaceAll(".", ""));
  return Number(t.replace(",", "."));
}

/**
 * El alcance que resulta de un libro. Lo que no se puede leer sin adivinar (una
 * cantidad que no es número, el mismo componente dos veces en una sede) es un
 * error, no un aviso: de aquí salen las cifras del proyecto.
 */
export function alcanceDesdeLibro(
  hojas: readonly Hoja[],
  lectura: LecturaLibro,
  actual: readonly ActivoAlcance[],
  municipioDe: (valor: string) => string | null,
): { activos: ActivoAlcance[]; avisos: string[] } | { error: string } {
  const { columnas: c, componentes, filtro, modo } = lectura;
  if (modo !== "actualizar" && (!c.nombre || !c.municipio)) return { error: "Para traer sedes nuevas indica las columnas del nombre y del municipio." };
  if (componentes.some((k) => Boolean(k.nombre) === Boolean(k.columnaNombre))) return { error: "Cada componente lleva un nombre fijo o la columna de donde sale, no los dos." };

  const pedidas = [
    ...Object.values(c),
    ...componentes.flatMap((k) => [k.columnaNombre, k.columnaCantidad]),
    ...filtro.map((f) => f.columna),
  ].filter((x): x is string => x !== null);
  const fuente = fuenteDeLibro(hojas, lectura.hoja, [...new Set(pedidas)]);
  if ("error" in fuente) return fuente;
  const claves = fuente.columnas.map(claveEncabezado);
  const leer = (fila: Valor[], columna: string | null) => (columna === null ? null : fila[claves.indexOf(claveEncabezado(columna))]);

  const repetidas = [...new Set(pedidas)].filter((p) => claves.filter((k) => k === claveEncabezado(p)).length > 1);
  if (repetidas.length > 0) return { error: `La hoja tiene más de una columna llamada ${lista(repetidas)}: no se sabe cuál leer.` };

  let filas = fuente.filas;
  for (const { columna, valores } of filtro) {
    const hay = new Set(fuente.filas.map((f) => claveEncabezado(texto(leer(f, columna)))));
    const faltan = valores.filter((v) => !hay.has(claveEncabezado(v)));
    if (faltan.length > 0 || valores.length === 0) return { error: `La columna "${columna}" no tiene ${lista(faltan)}. Tiene: ${lista([...hay])}.` };
    const quiere = new Set(valores.map(claveEncabezado));
    filas = filas.filter((f) => quiere.has(claveEncabezado(texto(leer(f, columna)))));
  }

  const previos = new Map(actual.map((a) => [a.codigo, a]));
  // Lo que este libro sabe de los componentes: los fijos y los que nombra su columna. Los demás se conservan.
  const propios = new Set(componentes.flatMap((k) => (k.nombre ? [k.nombre] : fuente.filas.map((f) => texto(leer(f, k.columnaNombre)) ?? ""))).map(claveEncabezado));

  const leidos = new Map<string, ActivoAlcance>();
  const avisos: string[] = [];
  const sinCodigo: string[] = [];
  const ajenos: string[] = [];
  const municipiosRaros = new Set<string>();

  for (const [i, fila] of filas.entries()) {
    const codigo = valorClave(leer(fila, c.codigo)).toUpperCase();
    const nombre = texto(leer(fila, c.nombre));
    if (!codigo) {
      sinCodigo.push(nombre ?? `fila ${i + 1}`);
      continue;
    }
    const previo = previos.get(codigo);
    if (!previo && modo === "actualizar") {
      ajenos.push(nombre ?? codigo);
      continue;
    }

    const nuevos: ComponenteActivo[] = [];
    for (const k of componentes) {
      const nombreComponente = k.nombre ?? texto(leer(fila, k.columnaNombre));
      if (!nombreComponente) continue;
      const cantidad = k.columnaCantidad === null ? null : numero(leer(fila, k.columnaCantidad));
      if (Number.isNaN(cantidad)) return { error: `En ${nombre ?? codigo}, "${k.columnaCantidad}" trae "${texto(leer(fila, k.columnaCantidad))}", que no es una cantidad.` };
      // Vacío o cero es que esa sede no lo recibe.
      if (k.columnaCantidad !== null && !cantidad) continue;
      nuevos.push({ nombre: nombreComponente, cantidad, ...(k.porConfirmar && { porConfirmar: true as const }) });
    }

    const mismaSede = leidos.get(codigo);
    if (mismaSede && nombre && claveEncabezado(mismaSede.nombre) !== claveEncabezado(nombre)) {
      return { error: `El código ${codigo} está en dos sedes distintas: ${mismaSede.nombre} y ${nombre}. Revisa si la columna "${c.codigo}" es el código de la sede y no el de la institución.` };
    }
    const deEstaSede = mismaSede?.componentes ?? (previo?.componentes ?? []).filter((x) => !propios.has(claveEncabezado(x.nombre)));
    const juntos = [...deEstaSede, ...nuevos];
    if (new Set(juntos.map((x) => claveEncabezado(x.nombre))).size !== juntos.length) return { error: `${nombre ?? codigo} trae dos veces el mismo componente en "${lectura.hoja ?? "la hoja"}". Corrige el libro o usa un filtro.` };

    const crudo = texto(leer(fila, c.municipio));
    const municipio = crudo ? municipioDe(crudo) : null;
    if (crudo && !municipio) municipiosRaros.add(crudo);
    const base = mismaSede ?? previo;
    leidos.set(codigo, {
      codigo,
      nombre: nombre ?? base?.nombre ?? codigo,
      municipio: municipio ?? crudo ?? base?.municipio ?? "Sin municipio",
      grupo: texto(leer(fila, c.grupo)) ?? base?.grupo ?? null,
      componentes: juntos,
      concepto: texto(leer(fila, c.concepto)) ?? base?.concepto ?? null,
      soporte: texto(leer(fila, c.soporte)) ?? base?.soporte ?? null,
    });
  }

  if (leidos.size === 0) return { error: "Ninguna fila del libro sirvió para el alcance. Revisa la hoja, la columna del código y el filtro." };
  if (sinCodigo.length > 0) avisos.push(`${sinCodigo.length} filas sin código no entraron: ${lista(sinCodigo)}.`);
  if (ajenos.length > 0) avisos.push(`${ajenos.length} sedes del libro no están en el alcance y no se agregaron: ${lista(ajenos)}.`);
  if (municipiosRaros.size > 0) avisos.push(`Estos municipios no son del departamento del proyecto: ${lista([...municipiosRaros])}.`);
  const sinLeer = actual.filter((a) => !leidos.has(a.codigo));
  if (modo === "actualizar" && sinLeer.length > 0) avisos.push(`${sinLeer.length} sedes del alcance no están en el libro y quedan como estaban: ${lista(sinLeer.map((a) => a.nombre))}.`);

  return { activos: modo === "completo" ? [...leidos.values()] : [...sinLeer, ...leidos.values()], avisos };
}
