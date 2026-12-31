import { claveEncabezado } from "@/lib/libros";

/**
 * Lo que el código comprueba de un Excel que Hugo hizo a partir de otro, antes
 * de entregarlo: que no se pierdan hojas y que las barras de un cronograma
 * lleguen a donde dicen las fechas. Eran instrucciones y no siempre se
 * cumplían (docs/incidentes/2026-12-cronograma-corrido-con-barras-cortas.md).
 */
type Celda = { texto: string; color: string | null };
type Hoja = { nombre: string; filas: readonly (readonly Celda[])[] };

/** Una fecha que dio el equipo o que sale de un plazo, como la declara Hugo: AAAA-MM-DD. */
export type FechaDeActividad = { actividad: string; inicio?: string; fin?: string };

export type RevisionDeLibro = {
  /** Lo que impide entregar el archivo: Hugo lo corrige y lo vuelve a generar. */
  problemas: string[];
  /** También lo impide, pero solo le sirve a Hugo: le falta declarar una fecha o la puso en una actividad que no existe. */
  porDeclarar: string[];
  /** Lo que cambió y puede ser lo pedido: se entrega y el equipo lo lee bajo la respuesta. */
  cambios: string[];
};

const DIA = 86_400_000;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** Un encabezado con formato de fecha sale en inglés. */
const ABREVIADOS: Record<string, number> = { ene: 0, jan: 0, feb: 1, mar: 2, abr: 3, apr: 3, may: 4, jun: 5, jul: 6, ago: 7, aug: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11, dec: 11 };
const MES_CON_ANO = new RegExp(`(?<![a-z])(${Object.keys(ABREVIADOS).join("|")})[a-z]*\\.?[\\s/.'’-]*(?:del? )?(20\\d{2}|\\d{2})(?!\\d)`);
const SEMANA = /^(?:s|sem|semana)?[\s.]*([1-5])$/;

/** Un título que menciona un mes es más largo que un encabezado de columna. */
const MAX_LARGO_ENCABEZADO = 30;
const FILAS_DE_ENCABEZADO = 15;
const MIN_MESES = 3;

type Casilla = { columna: number; desde: number; hasta: number; nombre: string };

const diaDe = (ano: number, mes: number, dia: number) => Date.UTC(ano, mes, dia);
const finDeMes = (ano: number, mes: number) => Date.UTC(ano, mes + 1, 0);

const fechaLarga = (t: number) => `${new Date(t).getUTCDate()} de ${MESES[new Date(t).getUTCMonth()]} de ${new Date(t).getUTCFullYear()}`;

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

type MesDeHoja = { ano: number; mes: number; columnas: readonly number[]; rotulos: readonly string[] };

/** Las semanas de un cronograma que las rotula con la fecha en que empiezan: cada una llega hasta la siguiente. */
function semanasConFecha(meses: readonly MesDeHoja[]): Casilla[] | null {
  const inicios = meses.flatMap((m) => m.columnas.map((columna, i) => ({ columna, desde: inicioDeSemana(m.rotulos[i], m.ano, m.mes) })));
  if (inicios.some(({ desde }, i) => desde === null || (i > 0 && desde <= inicios[i - 1].desde!))) return null;
  return inicios.map(({ columna, desde }, i) => ({ columna, desde: desde!, hasta: (inicios[i + 1]?.desde ?? desde! + 7 * DIA) - DIA, nombre: `la semana del ${fechaLarga(desde!)}` }));
}

/** Los días que cubre cada columna de un mes, o null si no se sabe cómo está partido. */
function partirMes({ ano, mes, columnas, rotulos }: MesDeHoja): Casilla[] | null {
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

type Calendario = { fila: number; casillas: Casilla[] };

/** La fila de los meses de un cronograma, si la hoja tiene una. */
function filaDeMeses(hoja: Hoja) {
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
function anoEquivocado(hoja: Hoja): string | null {
  const meses = filaDeMeses(hoja)?.meses ?? [];
  const i = meses.findIndex((m, k) => k > 0 && m.ano !== meses[k - 1].ano + (m.mes === 0 ? 1 : 0));
  return i < 0 ? null : `En la hoja «${hoja.nombre}», después de «${meses[i - 1].texto}» sigue «${meses[i].texto}»: el año no corresponde.`;
}

/** Las columnas de un cronograma con las fechas que cubren, si la hoja tiene una fila de meses con su año. */
function calendarioDe(hoja: Hoja): Calendario | null {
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
  const casillas = porNumero.every((c) => c !== null) ? porNumero.flat() : semanasConFecha(partes);
  return casillas && { fila, casillas };
}

type Barra = { clave: string; codigo: string | null; actividad: string; nombre: string; pintadas: number[]; fechas: Pick<FechaDeActividad, "inicio" | "fin"> };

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
 * Las actividades de un cronograma con las casillas pintadas. Una franja de
 * sección, pintada entera, no es una barra. Sin ninguna pintada no hay qué
 * comparar: las barras pueden ir con formato condicional.
 */
function barrasDe(hoja: Hoja, { fila, casillas }: Calendario): Barra[] {
  const filas = hoja.filas.slice(fila + 1);
  const fondo = fondoDe(filas, casillas);
  const columna = (nombre: RegExp) => hoja.filas[fila].slice(0, casillas[0].columna).findIndex((c) => nombre.test(claveEncabezado(c.texto)));
  const [deInicio, deFin] = [columna(/^(?:fecha (?:de )?)?inicio$/), columna(/^(?:fecha (?:de )?)?(?:fin|final|terminacion)$/)];
  const barras = filas.flatMap((celdas) => {
    const [primera, segunda] = celdas.slice(0, casillas[0].columna).map((c) => c.texto).filter(Boolean);
    if (!primera) return [];
    const pintadas = casillas.flatMap((c, i) => (celdas[c.columna]?.color && celdas[c.columna].color !== fondo ? [i] : []));
    if (pintadas.length === casillas.length) return [];
    const codigo = CODIGO.test(primera) ? primera.replace(/\.$/, "") : null;
    const actividad = codigo ? (segunda ?? "") : primera;
    const corta = actividad.length > 60 ? `${actividad.slice(0, 57).trimEnd()}...` : actividad;
    return [{ clave: codigo ?? claveEncabezado(actividad), codigo, actividad, nombre: `«${codigo ? `${codigo} ` : ""}${corta}»`, pintadas, fechas: { inicio: fechaEscrita(celdas[deInicio]?.texto), fin: fechaEscrita(celdas[deFin]?.texto) } }];
  });
  return barras.some((b) => b.pintadas.length) ? barras : [];
}

const seguida = (pintadas: readonly number[]) => pintadas.length > 0 && pintadas.at(-1)! - pintadas[0] === pintadas.length - 1;

/** El último día de un plazo de N meses que empieza ese día: del 14 de diciembre, 14 meses van hasta el 13 de febrero. */
function finDelPlazo(inicio: number, meses: number): number {
  const d = new Date(inicio);
  const [ano, mes] = [d.getUTCFullYear(), d.getUTCMonth() + meses];
  return Math.min(diaDe(ano, mes, d.getUTCDate()), finDeMes(ano, mes) + DIA) - DIA;
}

/** Los meses que dice durar una actividad. Un mínimo, un máximo o varios plazos en la misma línea no dicen cuánto mide la barra. */
function mesesDe(actividad: string): number | null {
  const texto = claveEncabezado(actividad);
  if (/\b(?:min|max|minimo|maximo|hasta|cada|despues|antes|primeros)\b/.test(texto)) return null;
  const plazos = new Set([...texto.matchAll(/(?<![\d.,])(\d{1,2})\)?\s*mes(?:es)?\b/g)].map((m) => Number(m[1])));
  return plazos.size === 1 ? [...plazos][0] : null;
}

const casillaDe = (casillas: readonly Casilla[], dia: number) => casillas.find((c) => c.desde <= dia && dia <= c.hasta);

/** Un mes dibujado como cuatro semanas queda dos o tres días corto, y no es un error. */
const HOLGURA = 3 * DIA;

/** Las barras que no miden los meses que dice su actividad, por su clave. */
function barrasDeOtroLargo(barras: readonly Barra[], casillas: readonly Casilla[]): Map<string, string> {
  const malas = new Map<string, string>();
  for (const b of barras) {
    const meses = mesesDe(b.actividad);
    if (!meses || !seguida(b.pintadas)) continue;
    const [primera, ultima] = [casillas[b.pintadas[0]], casillas[b.pintadas.at(-1)!]];
    const [antes, despues] = [finDelPlazo(primera.desde, meses), finDelPlazo(primera.hasta, meses)];
    // Una barra que llega al borde del cronograma puede seguir fuera de él.
    const enElBorde = ultima === casillas.at(-1) && ultima.hasta < antes;
    if (enElBorde || (ultima.hasta >= antes - HOLGURA && ultima.desde <= despues)) continue;
    malas.set(b.clave, `${b.nombre} dice ${meses} ${meses === 1 ? "mes" : "meses"} y su barra va de ${primera.nombre} a ${ultima.nombre}. Ese plazo termina entre el ${fechaLarga(antes)} y el ${fechaLarga(despues)}.`);
  }
  return malas;
}

const diaIso = (iso: string | undefined) => (iso ? Date.parse(`${iso}T00:00:00Z`) : null);

function barraDe(actividad: string, barras: readonly Barra[]): Barra | undefined {
  const buscada = claveEncabezado(actividad);
  const codigo = /^\d+(?:\.\d+)+/.exec(buscada)?.[0];
  return barras.find((b) => (codigo ? b.codigo === codigo : claveEncabezado(b.actividad).includes(buscada)));
}

/** Las barras que no empiezan o no terminan en la fecha declarada. */
function barrasFueraDeFecha(fechas: readonly FechaDeActividad[], barras: readonly Barra[], casillas: readonly Casilla[]): string[] {
  return fechas.flatMap((f) => {
    const b = barraDe(f.actividad, barras);
    if (!b) return [];
    const inicio = diaIso(f.inicio);
    const meses = mesesDe(b.actividad);
    const fin = diaIso(f.fin) ?? (inicio !== null && meses ? finDelPlazo(inicio, meses) : null);
    const [abre, cierra] = [casillas[0].desde, casillas.at(-1)!.hasta];
    if (!b.pintadas.length) {
      // Un hecho anterior al primer mes va con su fecha en el texto, sin barra.
      const cabe = [inicio, fin].some((d) => d !== null && d >= abre && d <= cierra);
      return cabe ? [`${b.nombre} quedó sin barra y su fecha sí cabe en el cronograma.`] : [];
    }
    const [primera, ultima] = [casillas[b.pintadas[0]], casillas[b.pintadas.at(-1)!]];
    const mal = (dia: number | null, casilla: Casilla, verbo: string) => {
      if (dia === null || (casilla.desde <= dia && dia <= casilla.hasta)) return [];
      if ((dia < abre && casilla === casillas[0]) || (dia > cierra && casilla === casillas.at(-1))) return [];
      const debida = casillaDe(casillas, dia);
      return [`${b.nombre} ${verbo} el ${fechaLarga(dia)}${debida ? `, que es ${debida.nombre},` : ""} y su barra ${verbo} en ${casilla.nombre}.`];
    };
    return [...mal(inicio, primera, "empieza"), ...mal(fin, ultima, "termina")];
  });
}

/** Con menos actividades en común pueden ser dos cuadros distintos. */
const MIN_EN_COMUN = 3;
const PARTE_EN_COMUN = 0.6;

const filasClave = (hoja: Hoja) =>
  new Set(hoja.filas.flatMap((f) => { const t = f.filter((c) => c.texto).slice(0, 2).map((c) => claveEncabezado(c.texto)); return t.length === 2 ? [t.join("|")] : []; }));

/** Si una hoja es la misma tabla que otra: comparten la mayoría de las filas, por sus dos primeras celdas. */
function mismaTabla(antes: Hoja, ahora: Hoja): boolean {
  const [a, b] = [filasClave(antes), filasClave(ahora)];
  const comunes = [...a].filter((x) => b.has(x)).length;
  return comunes >= MIN_EN_COMUN && comunes >= a.size * PARTE_EN_COMUN;
}

const mismoNombre = (a: Hoja, b: Hoja) => claveEncabezado(a.nombre) === claveEncabezado(b.nombre);

/**
 * El libro del que salió el nuevo, o null si es un cuadro hecho con datos de
 * otros. Comparten una hoja con el mismo nombre, o un cronograma, y sus filas.
 */
function originalDe(nuevo: readonly Hoja[], originales: readonly (readonly Hoja[])[]): readonly Hoja[] | null {
  return originales.find((o) => o.some((a) => nuevo.some((b) => (mismoNombre(a, b) || (calendarioDe(a) && calendarioDe(b))) && mismaTabla(a, b)))) ?? null;
}

const lista = (nombres: readonly string[]) => nombres.map((n) => `«${n}»`).join(", ");
const MAX_LINEAS = 8;
const recortar = (lineas: readonly string[]) => (lineas.length > MAX_LINEAS ? [...lineas.slice(0, MAX_LINEAS), `Y ${lineas.length - MAX_LINEAS} más del mismo tipo.`] : [...lineas]);

/**
 * Revisa un Excel antes de entregarlo. `originales` son los libros que leyó el
 * script y `fechas`, las que Hugo declaró para las actividades.
 */
export function revisarLibro(nuevo: readonly Hoja[], originales: readonly (readonly Hoja[])[], fechas: readonly FechaDeActividad[] = []): RevisionDeLibro {
  const original = originalDe(nuevo, originales);
  const problemas: string[] = [];
  const porDeclarar: string[] = [];
  const cambios: string[] = [];

  const perdidas = (original ?? []).filter((a) => a.filas.some((f) => f.some((c) => c.texto)) && !nuevo.some((b) => mismoNombre(a, b) || mismaTabla(a, b)));
  if (perdidas.length) problemas.push(`Al archivo le faltan hojas del original: ${lista(perdidas.map((h) => h.nombre))}.`);

  const yaMal = new Set((original ?? []).map(anoEquivocado));
  problemas.push(...nuevo.map(anoEquivocado).filter((p) => p !== null && !yaMal.has(p)).map((p) => p!));

  const cronogramas = nuevo.flatMap((hoja) => {
    const calendario = calendarioDe(hoja);
    if (!calendario) {
      const teniaBarras = original?.some((a) => calendarioDe(a) && (mismoNombre(a, hoja) || mismaTabla(a, hoja)));
      if (filaDeMeses(hoja) && !anoEquivocado(hoja) && (fechas.length || teniaBarras)) cambios.push(`No pude comprobar las barras de la hoja «${hoja.nombre}»: las semanas no corresponden a los meses del encabezado.`);
      return [];
    }
    const barras = barrasDe(hoja, calendario);
    const antes = original?.find((a) => mismoNombre(a, hoja) && calendarioDe(a)) ?? original?.find((a) => calendarioDe(a) && mismaTabla(a, hoja));
    const calendarioAntes = antes && calendarioDe(antes);
    if (!barras.length) {
      // Sin original ni fechas puede ser una plantilla por llenar.
      const debia = fechas.length > 0 || (antes && calendarioAntes && barrasDe(antes, calendarioAntes).length > 0);
      if (debia) problemas.push(`El cronograma de la hoja «${hoja.nombre}» no tiene barras. Píntalas con color de relleno en las celdas, no con formato condicional.`);
      return [];
    }
    return [{
      casillas: calendario.casillas,
      barras,
      antes: antes && calendarioAntes ? { casillas: calendarioAntes.casillas, barras: barrasDe(antes, calendarioAntes) } : null,
    }];
  });

  let seMovio = false;
  for (const { casillas, barras, antes } of cronogramas) {
    const previas = new Map(antes?.barras.map((b) => [b.clave, b]));
    // Lo que ya venía mal en el libro del equipo no lo hizo Hugo.
    const yaEstaban = antes ? barrasDeOtroLargo(antes.barras, antes.casillas) : new Map<string, string>();
    const malas = barrasDeOtroLargo(barras, casillas);
    problemas.push(...[...malas].filter(([clave]) => !yaEstaban.has(clave)).map(([, texto]) => texto));

    // Las fechas que el mismo archivo trae en columnas, salvo las de una actividad que ya se señaló.
    const escritas = barras.filter((b) => !malas.has(b.clave) && (b.fechas.inicio || b.fechas.fin)).map((b) => ({ actividad: b.codigo ?? b.actividad, ...b.fechas }));
    problemas.push(...barrasFueraDeFecha(escritas, barras, casillas));

    if (!antes) continue;
    const desde = (b: Barra, cs: readonly Casilla[]) => (b.pintadas.length ? cs[b.pintadas[0]].desde : null);
    for (const b of barras) {
      const previa = previas.get(b.clave);
      if (!previa) continue;
      if (desde(b, casillas) !== desde(previa, antes.casillas) || b.pintadas.length !== previa.pintadas.length) seMovio = true;
      const diferencia = b.pintadas.length - previa.pintadas.length;
      // Al mover una fecha dentro de la semana, la misma duración puede tocar una casilla más.
      if (!b.pintadas.length || !previa.pintadas.length || diferencia === 0 || diferencia === 1) continue;
      if (malas.has(b.clave) || (mesesDe(b.actividad) && seguida(b.pintadas))) continue;
      cambios.push(`${b.nombre} pasó de ${previa.pintadas.length} a ${b.pintadas.length} casillas.`);
    }
    // Pasa al empezar el calendario más tarde. Puede ser lo pedido, pero el equipo tiene que saberlo.
    const sinBarra = barras.filter((b) => !b.pintadas.length && previas.get(b.clave)?.pintadas.length);
    if (sinBarra.length) cambios.push(`Estas actividades tenían barra en el original y ya no: ${sinBarra.map((b) => b.nombre).join(", ")}.`);
    const quedan = new Set(barras.map((b) => b.clave));
    const quitadas = antes.barras.filter((b) => b.codigo && !quedan.has(b.clave));
    if (quitadas.length) cambios.push(`Ya no están estas actividades del original: ${quitadas.map((b) => b.nombre).join(", ")}.`);
  }

  if (fechas.length && cronogramas.length) {
    const faltan = fechas.filter((f) => !cronogramas.some((c) => barraDe(f.actividad, c.barras)));
    if (faltan.length) porDeclarar.push(`En el cronograma no están estas actividades de fechas: ${lista(faltan.map((f) => f.actividad))}. Usa su número o su nombre exacto.`);
    // En un libro con varias versiones, las fechas son de la que cambió: basta con que cuadren en una.
    const porHoja = cronogramas.map((c) => barrasFueraDeFecha(fechas, c.barras, c.casillas));
    problemas.push(...porHoja.reduce((mejor, p) => (p.length < mejor.length ? p : mejor)));
  } else if (seMovio) {
    porDeclarar.push("Cambiaste las barras de un cronograma sin declarar fechas. Pon en fechas la actividad y el inicio o el fin que dio el equipo, para comprobar que las barras lleguen ahí.");
  }

  return { problemas: recortar([...new Set(problemas)]), porDeclarar, cambios: recortar(cambios) };
}
