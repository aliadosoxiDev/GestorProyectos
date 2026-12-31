import { claveEncabezado } from "@/lib/libros";

/**
 * Leer un cronograma de Excel dibujado con casillas de color o marcadas con X:
 * qué días cubre cada columna y qué casillas ocupa cada actividad. Lo usan el
 * control que revisa los Excel de Hugo y la herramienta que corre las barras.
 */
export type Celda = { texto: string; color: string | null };
export type Hoja = { nombre: string; filas: readonly (readonly Celda[])[] };

/** Una fecha que dio el equipo o que sale de un plazo, como la declara Hugo: AAAA-MM-DD. */
export type FechaDeActividad = { actividad: string; inicio?: string; fin?: string };

export const DIA = 86_400_000;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** Un encabezado con formato de fecha sale en inglés. */
const ABREVIADOS: Record<string, number> = { ene: 0, jan: 0, feb: 1, mar: 2, abr: 3, apr: 3, may: 4, jun: 5, jul: 6, ago: 7, aug: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11, dec: 11 };
const MES_CON_ANO = new RegExp(`(?<![a-z])(${Object.keys(ABREVIADOS).join("|")})[a-z]*\\.?[\\s/.'’-]*(?:del? )?(20\\d{2}|\\d{2})(?!\\d)`);
const SEMANA = /^(?:s|sem|semana)?[\s.]*([1-5])$/;

/** Un título que menciona un mes es más largo que un encabezado de columna. */
const MAX_LARGO_ENCABEZADO = 30;
const FILAS_DE_ENCABEZADO = 15;
const MIN_MESES = 3;

export type Casilla = { columna: number; desde: number; hasta: number; nombre: string };

export const diaDe = (ano: number, mes: number, dia: number) => Date.UTC(ano, mes, dia);
export const finDeMes = (ano: number, mes: number) => Date.UTC(ano, mes + 1, 0);

export const fechaLarga = (t: number) => `${new Date(t).getUTCDate()} de ${MESES[new Date(t).getUTCMonth()]} de ${new Date(t).getUTCFullYear()}`;

/** El día en que empieza una semana rotulada con su fecha: «17/08», «3 ago 26», «S1 03» o solo «17». */
const FECHA_DE_SEMANA = new RegExp(`^(?:s\\d )?(\\d{1,2})(?:[\\s/.-]+(?:(\\d{1,2})|(${Object.keys(ABREVIADOS).join("|")})[a-z]*))?(?:[\\s/.-]+\\d{2,4})?$`);

/** Una fecha sin formato sale como los días desde 1900: 46202 es el 29 de junio de 2026. */
const FECHA_INTERNA = /^4\d{4}$/;
const DIAS_HASTA_1970 = 25_569;

function inicioDeSemana(rotulo: string, ano: number, mes: number): number | null {
  if (FECHA_INTERNA.test(rotulo)) return (Number(rotulo) - DIAS_HASTA_1970) * DIA;
  const m = FECHA_DE_SEMANA.exec(claveEncabezado(rotulo));
  if (!m) return null;
  const escrito = m[2] ? Number(m[2]) - 1 : m[3] ? ABREVIADOS[m[3]] : mes;
  // La semana del 29 de junio puede ir bajo julio, y la del 28 de diciembre bajo enero.
  const corrido = [-1, 0, 1].find((d) => (mes + d + 12) % 12 === escrito);
  const dia = Number(m[1]);
  if (corrido === undefined || dia < 1 || dia > new Date(finDeMes(ano, mes + corrido)).getUTCDate()) return null;
  return diaDe(ano, mes + corrido, dia);
}

export type MesDeHoja = { ano: number; mes: number; columnas: readonly number[]; rotulos: readonly string[] };

/** Las semanas de un cronograma que las rotula con la fecha en que empiezan: cada una llega hasta la siguiente. */
function semanasConFecha(meses: readonly MesDeHoja[]): Casilla[] | null {
  const inicios = meses.flatMap((m) => m.columnas.map((columna, i) => ({ columna, desde: inicioDeSemana(m.rotulos[i], m.ano, m.mes) })));
  if (inicios.some(({ desde }, i) => desde === null || (i > 0 && desde <= inicios[i - 1].desde!))) return null;
  return inicios.map(({ columna, desde }, i) => ({ columna, desde: desde!, hasta: (inicios[i + 1]?.desde ?? desde! + 7 * DIA) - DIA, nombre: `la semana del ${fechaLarga(desde!)}` }));
}

/** Los días que cubre cada columna de un mes, o null si no se sabe cómo está partido. */
export function partirMes({ ano, mes, columnas, rotulos }: MesDeHoja): Casilla[] | null {
  const delMes = `${MESES[mes]} de ${ano}`;
  const fin = finDeMes(ano, mes);
  if (columnas.length === 1) return [{ columna: columnas[0], desde: diaDe(ano, mes, 1), hasta: fin, nombre: delMes }];
  const escritas = rotulos.map((r) => Number(SEMANA.exec(claveEncabezado(r))?.[1] ?? 0));
  const sinRotulo = rotulos.every((r) => !r) && (columnas.length === 4 || columnas.length === 5);
  const semanas = escritas.every(Boolean) ? escritas : sinRotulo ? columnas.map((_, i) => i + 1) : null;
  if (!semanas || semanas.some((s, i) => i > 0 && s <= semanas[i - 1])) return null;
  const ultima = Math.max(4, semanas.at(-1)!);
  return columnas.map((columna, i) => ({
    columna,
    desde: diaDe(ano, mes, 1 + 7 * (semanas[i] - 1)),
    hasta: semanas[i] === ultima ? fin : diaDe(ano, mes, 7 * semanas[i]),
    nombre: `la semana ${semanas[i]} de ${delMes}`,
  }));
}

/** `meses` es cómo está partido cada mes. `conFechas` si las semanas van rotuladas con el día en que empiezan. */
export type Calendario = { fila: number; casillas: Casilla[]; meses: MesDeHoja[]; conFechas: boolean };

/** La fila de los meses de un cronograma, si la hoja tiene una. */
export function filaDeMeses(hoja: Hoja) {
  for (const [fila, celdas] of hoja.filas.slice(0, FILAS_DE_ENCABEZADO).entries()) {
    const meses = celdas.flatMap(({ texto }, columna) => {
      const m = texto.length <= MAX_LARGO_ENCABEZADO ? MES_CON_ANO.exec(claveEncabezado(texto)) : null;
      return m ? [{ columna, texto, mes: ABREVIADOS[m[1]], ano: Number(m[2].length === 2 ? `20${m[2]}` : m[2]) }] : [];
    });
    // Otra columna puede nombrar un mes, como «Estado (31 dic 2026)»: cuenta la seguidilla más larga.
    const seguidos = meses.reduce<(typeof meses)[]>((grupos, m) => {
      const ultimo = grupos.at(-1)?.at(-1);
      if (ultimo && m.mes === (ultimo.mes + 1) % 12) grupos.at(-1)!.push(m);
      else grupos.push([m]);
      return grupos;
    }, []).sort((a, b) => b.length - a.length)[0] ?? [];
    if (seguidos.length >= MIN_MESES) return { fila, celdas, meses: seguidos };
  }
  return null;
}

/** El primer mes con el año equivocado: después de «DIC/26» va «ENE/27». */
export function anoEquivocado(hoja: Hoja): string | null {
  const meses = filaDeMeses(hoja)?.meses ?? [];
  const i = meses.findIndex((m, k) => k > 0 && m.ano !== meses[k - 1].ano + (m.mes === 0 ? 1 : 0));
  return i < 0 ? null : `En la hoja «${hoja.nombre}», después de «${meses[i - 1].texto}» sigue «${meses[i].texto}»: el año no corresponde.`;
}

/** Las columnas de un cronograma con las fechas que cubren, si la hoja tiene una fila de meses con su año. */
export function calendarioDe(hoja: Hoja): Calendario | null {
  const encabezado = filaDeMeses(hoja);
  if (!encabezado || anoEquivocado(hoja)) return null;
  const { fila, celdas, meses } = encabezado;
  const debajo = hoja.filas[fila + 1] ?? [];
  const ancho = meses.at(-1)!.columna - meses.at(-2)!.columna;
  // El último mes llega hasta su última semana rotulada: después puede haber columnas de observaciones.
  const rotulada = (c: number) => !!debajo[c]?.texto && (SEMANA.test(claveEncabezado(debajo[c].texto)) || FECHA_DE_SEMANA.test(claveEncabezado(debajo[c].texto)) || FECHA_INTERNA.test(debajo[c].texto));
  const partes = meses.map((m, i): MesDeHoja => {
    let hasta = meses[i + 1]?.columna ?? m.columna + 1;
    if (i === meses.length - 1) {
      if (rotulada(m.columna)) while (hasta < m.columna + 6 && !celdas[hasta]?.texto && rotulada(hasta)) hasta++;
      else hasta = Math.min(m.columna + ancho, Math.max(celdas.length, debajo.length));
    }
    const columnas = Array.from({ length: hasta - m.columna }, (_, k) => m.columna + k);
    return { ano: m.ano, mes: m.mes, columnas, rotulos: columnas.map((c) => debajo[c]?.texto ?? "") };
  });
  const porNumero = partes.map(partirMes);
  const numeradas = porNumero.every((c) => c !== null) ? porNumero.flat() : null;
  const casillas = numeradas ?? semanasConFecha(partes);
  return casillas && { fila, casillas, meses: partes, conFechas: !numeradas };
}

/** Lo que se escribe en una casilla para marcarla cuando no se pinta, o encima del color. */
export const esMarca = (texto: string | undefined) => /^(?:x|✓|✔|■|█|●|•|\*)+$/i.test(texto ?? "");

/**
 * `fila` es su lugar en `hoja.filas` y `pintadas`, sus lugares en `casillas`.
 * `sinColor` si las barras de la hoja son marcas y su color no dice nada.
 */
export type Barra = { sinColor: boolean; fila: number; clave: string; codigo: string | null; actividad: string; nombre: string; responsable: string; pintadas: number[]; fechas: Pick<FechaDeActividad, "inicio" | "fin"> };

const CODIGO = /^\d+(?:\.\d+)+\.?$/;

/** El color de las casillas vacías cuando la cuadrícula va pintada entera, o null si van sin color. */
function fondoDe(filas: readonly (readonly Celda[])[], casillas: readonly Casilla[]): string | null {
  const veces = new Map<string, number>();
  for (const celdas of filas) {
    // La fila de las semanas también va pintada, y no es la cuadrícula.
    if (!celdas.slice(0, casillas[0].columna).some((c) => c.texto)) continue;
    const colores = casillas.map((c) => celdas[c.columna]?.color ?? null);
    if (colores.includes(null) || new Set(colores).size < 2) continue;
    for (const c of colores) veces.set(c!, (veces.get(c!) ?? 0) + 1);
  }
  return [...veces].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const fechaEscrita = (texto: string | undefined) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto ?? "");
  return m && Number(m[2]) <= 12 ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
};

/**
 * Las actividades de un cronograma con las casillas pintadas o marcadas. Una
 * franja de sección, pintada entera, no es una barra. Sin ninguna no hay qué
 * comparar: las barras pueden ir con formato condicional.
 */
export function barrasDe(hoja: Hoja, { fila, casillas }: Calendario): Barra[] {
  const filas = hoja.filas.slice(fila + 1);
  const fondo = fondoDe(filas, casillas);
  const columna = (nombre: RegExp) => hoja.filas[fila].slice(0, casillas[0].columna).findIndex((c) => nombre.test(claveEncabezado(c.texto)));
  // Con los encabezados unidos hacia abajo, este puede estar en una fila de más arriba.
  const deResponsable = hoja.filas.slice(0, fila + 2).map((f) => f.slice(0, casillas[0].columna).findIndex((c) => /^responsables?\b/.test(claveEncabezado(c.texto)))).find((c) => c >= 0) ?? -1;
  const [deInicio, deFin] = [columna(/^(?:fecha (?:de )?)?inicio$/), columna(/^(?:fecha (?:de )?)?(?:fin|final|terminacion)$/)];
  const leer = (sinColor: boolean) => filas.flatMap((celdas, i): Barra[] => {
    const [primera, segunda] = celdas.slice(0, casillas[0].columna).map((c) => c.texto).filter(Boolean);
    if (!primera) return [];
    const ocupada = (c: Celda | undefined) => (sinColor ? esMarca(c?.texto) : !!c?.color && c.color !== fondo);
    const pintadas = casillas.flatMap((c, k) => (ocupada(celdas[c.columna]) ? [k] : []));
    if (!sinColor && pintadas.length === casillas.length) return [];
    const codigo = CODIGO.test(primera) ? primera.replace(/\.$/, "") : null;
    const actividad = codigo ? (segunda ?? "") : primera;
    const corta = actividad.length > 60 ? `${actividad.slice(0, 57).trimEnd()}...` : actividad;
    return [{ sinColor, fila: fila + 1 + i, clave: codigo ?? claveEncabezado(actividad), codigo, actividad, nombre: `«${codigo ? `${codigo} ` : ""}${corta}»`, responsable: celdas[deResponsable]?.texto ?? "", pintadas, fechas: { inicio: fechaEscrita(celdas[deInicio]?.texto), fin: fechaEscrita(celdas[deFin]?.texto) } }];
  });
  const conBarra = (barras: readonly Barra[]) => barras.filter((b) => b.pintadas.length).length;
  // Una X sobre el color es la misma barra. Si hay más filas con X que con color, el color es otra cosa.
  const [deColor, deMarca] = [leer(false), leer(true)];
  const barras = conBarra(deMarca) > conBarra(deColor) ? deMarca : deColor;
  return conBarra(barras) ? barras : [];
}

/**
 * Debajo de las actividades suelen ir notas, convenciones y un resumen con su
 * propia cuadrícula, que no se corre con ellas. Si las actividades van
 * numeradas, lo que no tiene número es otra cosa.
 */
export const soloActividades = (barras: readonly Barra[]): Barra[] => (barras.some((b) => b.codigo) ? barras.filter((b) => b.codigo) : barras.filter((b) => b.pintadas.length));

export const seguida = (pintadas: readonly number[]) => pintadas.length > 0 && pintadas.at(-1)! - pintadas[0] === pintadas.length - 1;

/** El último día de un plazo de N meses que empieza ese día: del 14 de diciembre, 14 meses van hasta el 13 de febrero. */
export function finDelPlazo(inicio: number, meses: number): number {
  const d = new Date(inicio);
  const [ano, mes] = [d.getUTCFullYear(), d.getUTCMonth() + meses];
  return Math.min(diaDe(ano, mes, d.getUTCDate()), finDeMes(ano, mes) + DIA) - DIA;
}

/** Los meses que dice durar una actividad. Un mínimo, un máximo o varios plazos en la misma línea no dicen cuánto mide la barra. */
export function mesesDe(actividad: string): number | null {
  const texto = claveEncabezado(actividad);
  if (/\b(?:min|max|minimo|maximo|hasta|cada|despues|antes|primeros)\b/.test(texto)) return null;
  const plazos = new Set([...texto.matchAll(/(?<![\d.,])(\d{1,2})\)?\s*mes(?:es)?\b/g)].map((m) => Number(m[1])));
  return plazos.size === 1 ? [...plazos][0] : null;
}

/**
 * Con una columna por mes, seis meses desde el 3 de mayo tocan siete columnas:
 * la última solo por dos días. Hasta una semana del mes no se pinta.
 */
const MAX_DIAS_SIN_PINTAR = 7;
export const apenasTocaElMes = (casilla: Casilla, dia: number) => casilla.hasta - casilla.desde >= 27 * DIA && dia >= casilla.desde && dia < casilla.desde + MAX_DIAS_SIN_PINTAR * DIA;

export const casillaDe = (casillas: readonly Casilla[], dia: number) => casillas.find((c) => c.desde <= dia && dia <= c.hasta);

export const diaIso = (iso: string | undefined) => (iso ? Date.parse(`${iso}T00:00:00Z`) : null);

/** La actividad que se nombra por su número o por parte de su nombre. */
export function barraDe(actividad: string, barras: readonly Barra[]): Barra | undefined {
  const buscada = claveEncabezado(actividad);
  const codigo = /^\d+(?:\.\d+)+/.exec(buscada)?.[0];
  return barras.find((b) => (codigo ? b.codigo === codigo : claveEncabezado(b.actividad).includes(buscada)));
}
