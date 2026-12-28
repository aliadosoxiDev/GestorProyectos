import { columnaDe, esFilaDeTotal, numero } from "./calculo-tablas";
import { normalizarNombre } from "./organizar-expediente";
import type { TablaEnCeldas } from "./tablas";

/** Palabras que un cuadro escribe y otro no: "IE", "SE" o "Sede" no distinguen una sede de otra. */
export const GENERICAS = new Set("sede sd se ie ce institucion educativa centro educativo de del la las los el y".split(" "));
/** Filas que se listan de cada grupo, y parecidas que se muestran de una fila sin pareja. */
export const MAX_FILAS_CRUCE = 60;
const MAX_PARECIDAS = 10;
/** Con más filas sin pareja que estas, de las parecidas va solo cuántas son: si no, la respuesta se llena de ellas. */
const MAX_CON_PARECIDAS = 30;
/** Comparaciones de un cruce. Más que esto no es un cuadro de sedes: hay que filtrar. */
const MAX_COMPARACIONES = 3_000_000;
/** Desde este largo se comparan también sin espacios ("Agua Salada" y "AGUASALADA"). */
const MIN_PEGADO = 6;

export type PedidoCruce = {
  /** Columnas que identifican la fila en cada cuadro, en el mismo orden: de lo general a lo particular. */
  columnasA: string[];
  columnasB: string[];
  /** Columnas de B que se muestran de cada pareja. Por la primera se agrupa. */
  mostrarDeB?: string[];
  /** Columnas de A que se suman en cada grupo. */
  sumarDeA?: string[];
};

type Sumas = Record<string, number>;
type Grupo = { filas: number; sumas?: Sumas };
type FilaB = { fila: string; datos?: Record<string, string> };

export type ResultadoCruce = {
  filasA: number;
  filasB: number;
  /** Filas de A con una sola pareja en B. */
  cruzan: Grupo & { porValor?: ({ valor: string } & Grupo)[]; lista: ({ a: string; b: string; datos?: Record<string, string> })[]; omitidas?: number };
  /**
   * Filas de A que coinciden con varias de B, o cuya única candidata también
   * coincide con otras de A (`tambienCoinciden`): hay que decidir cuál es.
   */
  ambiguas: Grupo & { lista: { a: string; candidatas: FilaB[]; tambienCoinciden?: string[] }[]; omitidas?: number };
  /** Filas de A que no aparecen en B, con las de B que comparten lo general (la misma institución). */
  sinCoincidencia: Grupo & { lista: { a: string; parecidas?: { cuantas: number; filas?: FilaB[] } }[]; omitidas?: number };
  /** Filas de B que no son pareja ni candidata de ninguna de A. Va siempre: Hugo pone cualquiera de los dos cuadros primero. */
  sinCoincidenciaEnA: { filas: number; lista: string[]; omitidas?: number };
  /** Una de las hojas se recortó al extraerla: el cruce es parcial. */
  parcial?: true;
};

type Celda = { palabras: Set<string>; pegado: string };
type Fila = { celdas: string[]; claves: Celda[] };

function celda(texto: string): Celda {
  const todas = normalizarNombre(texto).split(" ").filter(Boolean);
  const propias = todas.filter((p) => !GENERICAS.has(p));
  const utiles = propias.length ? propias : todas;
  return { palabras: new Set(utiles), pegado: utiles.join("") };
}

const contenida = (a: Celda, b: Celda) =>
  [...a.palabras].every((p) => b.palabras.has(p)) || (a.pegado.length >= MIN_PEGADO && b.pegado.includes(a.pegado));

/** Una celda vacía de lo general no descarta. La última columna, la que nombra la fila, tiene que traer algo. */
function coincide(a: Fila, b: Fila, hasta: number) {
  for (let i = 0; i < hasta; i++) {
    const [x, y] = [a.claves[i], b.claves[i]];
    if (!x.pegado || !y.pegado) {
      if (i === a.claves.length - 1) return false;
      continue;
    }
    if (!contenida(x, y) && !contenida(y, x)) return false;
  }
  return true;
}

const redondear = (n: number) => Math.round(n * 1e6) / 1e6;

/** Las filas de las tablas que tienen todas las columnas pedidas, o el error de la primera que no. */
function filasDe(tablas: readonly TablaEnCeldas[], claves: string[], otras: string[]) {
  const filas: Fila[] = [];
  const extras: string[][] = [];
  let error: { error: string; columnas: string[] } | null = null;
  let usadas = 0;
  let parcial = false;
  for (const t of tablas) {
    const indices = [...claves, ...otras].map((c) => columnaDe(t.columnas, c));
    const falla = indices.find((i) => typeof i !== "number");
    if (falla && typeof falla !== "number") {
      error ??= { error: falla.error, columnas: t.columnas };
      continue;
    }
    usadas++;
    parcial ||= Boolean(t.recortada);
    const posiciones = indices as number[];
    for (const f of t.filas) {
      if (esFilaDeTotal(f)) continue;
      const celdas = posiciones.slice(0, claves.length).map((i) => f[i] ?? "");
      if (!celdas.some((c) => c.trim())) continue;
      filas.push({ celdas, claves: celdas.map(celda) });
      extras.push(posiciones.slice(claves.length).map((i) => f[i] ?? ""));
    }
  }
  return usadas ? { filas, extras, parcial } : (error ?? { error: "Ninguna tabla coincide con ese encabezado.", columnas: [] });
}

/**
 * Las tablas de un documento que son el cuadro pedido. Si alguna tiene las
 * columnas con su nombre exacto, las que solo se parecen son otra cosa: la hoja
 * «Documentos» del seguimiento tiene «Sedes vinculadas», y sus 149 archivos
 * entraron al cruce como si fueran sedes.
 */
export function tablasDelCuadro(tablas: readonly TablaEnCeldas[], columnas: readonly string[]) {
  const exacta = (t: TablaEnCeldas) => {
    const nombres = new Set(t.columnas.map(normalizarNombre));
    return columnas.every((c) => nombres.has(normalizarNombre(c)));
  };
  if (!tablas.some(exacta)) return { tablas: [...tablas], excluidas: [] };
  const parecida = (t: TablaEnCeldas) => !exacta(t) && columnas.every((c) => typeof columnaDe(t.columnas, c) === "number");
  return { tablas: tablas.filter(exacta), excluidas: tablas.filter(parecida).map((t) => t.titulo) };
}

/**
 * Empareja en código las filas de un cuadro con las de otro por sus nombres, y
 * dice cuáles no aparecen. Hugo comparaba a ojo: de 19 sedes de una donación
 * avisó que faltaba una en el seguimiento y eran 10.
 */
export function cruzarTablas(
  tablasA: readonly TablaEnCeldas[],
  tablasB: readonly TablaEnCeldas[],
  { columnasA, columnasB, mostrarDeB = [], sumarDeA = [] }: PedidoCruce,
): ResultadoCruce | { error: string; cuadro?: "a" | "b"; columnas?: string[] } {
  if (columnasA.length !== columnasB.length) return { error: "Pide el mismo número de columnas en los dos cuadros, en el mismo orden." };
  const a = filasDe(tablasA, columnasA, sumarDeA);
  if ("error" in a) return { ...a, cuadro: "a" };
  const b = filasDe(tablasB, columnasB, mostrarDeB);
  if ("error" in b) return { ...b, cuadro: "b" };
  if (a.filas.length * b.filas.length > MAX_COMPARACIONES) return { error: "Los cuadros son demasiado grandes para cruzarlos completos. Pasa un filtro en filas." };

  const nombre = (f: Fila) => f.celdas.filter((c) => c.trim()).join(", ");
  const datosDe = (j: number): FilaB => ({
    fila: nombre(b.filas[j]),
    ...(mostrarDeB.length && { datos: Object.fromEntries(mostrarDeB.map((c, i) => [c, b.extras[j][i] || "(vacío)"])) }),
  });
  const grupo = (indices: number[]): Grupo => ({
    filas: indices.length,
    ...(sumarDeA.length && {
      sumas: Object.fromEntries(sumarDeA.map((c, i) => [c, redondear(indices.reduce((t, n) => t + (numero(a.extras[n][i]) || 0), 0))])),
    }),
  });
  const conTope = <T>(lista: T[]) => ({
    lista: lista.slice(0, MAX_FILAS_CRUCE),
    ...(lista.length > MAX_FILAS_CRUCE && { omitidas: lista.length - MAX_FILAS_CRUCE }),
  });

  const candidatas: [number, number][] = [];
  const varias: [number, number[]][] = [];
  const solas: [number, number[]][] = [];
  const n = columnasA.length;
  a.filas.forEach((fila, i) => {
    const encontradas = b.filas.flatMap((otra, j) => (coincide(fila, otra, n) ? [j] : []));
    // Entre "San José" y "San José Obrero" gana la que se llama igual, si es una sola.
    const iguales = encontradas.filter((j) => b.filas[j].claves[n - 1].pegado === fila.claves[n - 1].pegado);
    const elegidas = iguales.length === 1 ? iguales : encontradas;
    if (elegidas.length === 1) candidatas.push([i, elegidas[0]]);
    else if (elegidas.length) varias.push([i, elegidas]);
    else solas.push([i, n > 1 ? b.filas.flatMap((otra, j) => (coincide(fila, otra, n - 1) ? [j] : [])) : []]);
  });

  // Varias filas de A con la misma de B: si se llaman igual son renglones de lo
  // mismo. Si no, la pareja es de la que se llama como la de B, y las otras
  // quedan por decidir: «Santa Elena» y «Santa Elena, sede principal» son dos
  // sedes, y Hugo las reportó como un registro duplicado.
  const parejas: [number, number][] = [];
  const rivales = new Map<number, number[]>();
  const ultima = (f: Fila) => f.claves[n - 1].pegado;
  for (const [j, grupoDeB] of Map.groupBy(candidatas, ([, j]) => j)) {
    const nombres = new Set(grupoDeB.map(([i]) => ultima(a.filas[i])));
    for (const pareja of grupoDeB) {
      const [i] = pareja;
      if (nombres.size === 1 || ultima(a.filas[i]) === ultima(b.filas[j])) parejas.push(pareja);
      else {
        varias.push([i, [j]]);
        rivales.set(i, grupoDeB.flatMap(([k]) => (ultima(a.filas[k]) !== ultima(a.filas[i]) ? [k] : [])));
      }
    }
  }
  parejas.sort(([x], [y]) => x - y);
  varias.sort(([x], [y]) => x - y);

  const porValor = new Map<string, number[]>();
  if (mostrarDeB.length) for (const [i, j] of parejas) porValor.set(b.extras[j][0] || "(vacío)", [...(porValor.get(b.extras[j][0] || "(vacío)") ?? []), i]);

  const usadas = new Set([...parejas.map(([, j]) => j), ...varias.flatMap(([, js]) => js)]);
  const libres = b.filas.filter((_, j) => !usadas.has(j));

  return {
    filasA: a.filas.length,
    filasB: b.filas.length,
    cruzan: {
      ...grupo(parejas.map(([i]) => i)),
      ...(porValor.size && { porValor: [...porValor].map(([valor, indices]) => ({ valor, ...grupo(indices) })) }),
      ...conTope(parejas.map(([i, j]) => {
        const { fila, datos } = datosDe(j);
        return { a: nombre(a.filas[i]), b: fila, ...(datos && { datos }) };
      })),
    },
    ambiguas: {
      ...grupo(varias.map(([i]) => i)),
      ...conTope(varias.map(([i, js]) => ({
        a: nombre(a.filas[i]),
        candidatas: js.slice(0, MAX_PARECIDAS).map(datosDe),
        ...(rivales.has(i) && { tambienCoinciden: rivales.get(i)!.slice(0, MAX_PARECIDAS).map((k) => nombre(a.filas[k])) }),
      }))),
    },
    sinCoincidencia: {
      ...grupo(solas.map(([i]) => i)),
      ...conTope(solas.map(([i, js]) => ({
        a: nombre(a.filas[i]),
        ...(js.length && { parecidas: { cuantas: js.length, ...(solas.length <= MAX_CON_PARECIDAS && { filas: js.slice(0, MAX_PARECIDAS).map(datosDe) }) } }),
      }))),
    },
    sinCoincidenciaEnA: { filas: libres.length, ...conTope(libres.map(nombre)) },
    ...((a.parcial || b.parcial) && { parcial: true as const }),
  };
}
