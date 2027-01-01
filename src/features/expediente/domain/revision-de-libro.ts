import { claveEncabezado } from "@/lib/libros";
import {
  anoEquivocado,
  apenasTocaElMes,
  barraDe,
  barrasDe,
  calendarioDe,
  casillaDe,
  DIA,
  diaIso,
  fechaLarga,
  filaDeMeses,
  finDelPlazo,
  mesesDe,
  seguida,
  soloActividades,
  type Barra,
  type Casilla,
  type FechaDeActividad,
  type Hoja,
} from "./lectura-de-cronograma";

/**
 * Lo que el código comprueba de un Excel que Hugo hizo a partir de otro, antes
 * de entregarlo: que no se pierdan hojas y que las barras de un cronograma
 * lleguen a donde dicen las fechas. Eran instrucciones y no siempre se
 * cumplían (docs/incidentes/2026-12-cronograma-corrido-con-barras-cortas.md).
 */
export type RevisionDeLibro = {
  /** Lo que impide entregar el archivo: Hugo lo corrige y lo vuelve a generar. */
  problemas: string[];
  /** También lo impide, pero solo le sirve a Hugo: le falta declarar una fecha o la puso en una actividad que no existe. */
  porDeclarar: string[];
  /** Eso mismo, dicho para el equipo: las fechas que nadie comprobó. */
  sinComprobar: string[];
  /** Lo que cambió y puede ser lo pedido: se entrega y el equipo lo lee bajo la respuesta. */
  cambios: string[];
};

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
    // Si el fin sale del plazo y no lo dio nadie, el mes que apenas toca puede quedar sin pintar.
    const siguiente = casillaDe(casillas, ultima.hasta + DIA);
    const finPintado = fin !== null && !f.fin && siguiente && apenasTocaElMes(siguiente, fin) ? ultima.hasta : fin;
    const mal = (dia: number | null, casilla: Casilla, verbo: string) => {
      if (dia === null || (casilla.desde <= dia && dia <= casilla.hasta)) return [];
      if ((dia < abre && casilla === casillas[0]) || (dia > cierra && casilla === casillas.at(-1))) return [];
      const debida = casillaDe(casillas, dia);
      return [`${b.nombre} ${verbo} el ${fechaLarga(dia)}${debida ? `, que es ${debida.nombre},` : ""} y su barra ${verbo} en ${casilla.nombre}.`];
    };
    return [...mal(inicio, primera, "empieza"), ...mal(finPintado, ultima, "termina")];
  });
}

const responsables = (texto: string) => new Set(texto.split(/\s+-\s+|[/,;+]|\s+y\s+/i).map(claveEncabezado).filter(Boolean));

/**
 * Las actividades que empiezan antes que el contrato de su responsable y en el
 * original no: los términos de referencia que hace la gerencia, dos semanas
 * antes de contratarla. El contrato es la actividad de ese responsable que dice
 * durar más meses: una obra, una interventoría o la ejecución de una gerencia.
 */
function antesDeSuContrato(barras: readonly Barra[], casillas: readonly Casilla[], previas: ReadonlyMap<string, Barra>, casillasPrevias: readonly Casilla[]): string[] {
  const conPlazo = barras.filter((b) => b.pintadas.length && b.responsable && mesesDe(b.actividad));
  const masLargo = new Map<string, Barra>();
  for (const b of conPlazo) {
    const quien = claveEncabezado(b.responsable);
    if ((mesesDe(masLargo.get(quien)?.actividad ?? "") ?? 0) < mesesDe(b.actividad)!) masLargo.set(quien, b);
  }
  const contratos = [...masLargo.values()];
  return contratos.flatMap((contrato) => {
    const suyos = responsables(contrato.responsable);
    const contratoAntes = previas.get(contrato.clave);
    if (!contratoAntes?.pintadas.length) return [];
    const adelantadas = barras.filter((b) => {
      const antes = previas.get(b.clave);
      if (b === contrato || !b.pintadas.length || !antes?.pintadas.length) return false;
      const deEl = responsables(b.responsable);
      return [...suyos].every((r) => deEl.has(r)) && casillasPrevias[antes.pintadas[0]].desde >= casillasPrevias[contratoAntes.pintadas[0]].desde && casillas[b.pintadas[0]].desde < casillas[contrato.pintadas[0]].desde;
    });
    if (!adelantadas.length) return [];
    return [`Empiezan antes que ${contrato.nombre}, que es el plazo más largo de su responsable, y en el original no: ${adelantadas.map((b) => b.nombre).join(", ")}.`];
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
  const sinComprobar: string[] = [];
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
      if (debia) problemas.push(`El cronograma de la hoja «${hoja.nombre}» no tiene barras.`);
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
    const yaEstaban = antes ? barrasDeOtroLargo(soloActividades(antes.barras), antes.casillas) : new Map<string, string>();
    // Un resumen de plazos al final tiene su propia cuadrícula: «PROYECTO (16 MESES)» no se mide contra las semanas.
    const malas = barrasDeOtroLargo(soloActividades(barras), casillas);
    problemas.push(...[...malas].filter(([clave]) => !yaEstaban.has(clave)).map(([, texto]) => texto));

    // Las fechas que el mismo archivo trae en columnas, salvo las de una actividad que ya se señaló.
    const escritas = barras.filter((b) => !malas.has(b.clave) && (b.fechas.inicio || b.fechas.fin)).map((b) => ({ actividad: b.codigo ?? b.actividad, ...b.fechas }));
    problemas.push(...barrasFueraDeFecha(escritas, barras, casillas));

    if (!antes) continue;
    // Con el inicio y el fin declarados, el largo de la barra es el que se pidió.
    const conLargoDado = new Set(fechas.filter((f) => f.inicio && f.fin).map((f) => barraDe(f.actividad, barras)));
    const desde = (b: Barra, cs: readonly Casilla[]) => (b.pintadas.length ? cs[b.pintadas[0]].desde : null);
    for (const b of barras) {
      const previa = previas.get(b.clave);
      if (!previa) continue;
      if (desde(b, casillas) !== desde(previa, antes.casillas) || b.pintadas.length !== previa.pintadas.length) seMovio = true;
      const diferencia = b.pintadas.length - previa.pintadas.length;
      // Al mover una fecha dentro de la semana, la misma duración puede tocar una casilla más.
      if (!b.pintadas.length || !previa.pintadas.length || diferencia === 0 || diferencia === 1) continue;
      if (conLargoDado.has(b) || malas.has(b.clave) || (mesesDe(b.actividad) && seguida(b.pintadas))) continue;
      cambios.push(`${b.nombre} pasó de ${previa.pintadas.length} a ${b.pintadas.length} casillas.`);
    }
    if (antes.barras[0]?.sinColor && !barras[0]?.sinColor) cambios.push("Las barras del original van con X y en este van con color.");
    // Pasa al empezar el calendario más tarde. Puede ser lo pedido, pero el equipo tiene que saberlo.
    const cumplidas = new Set(fechas.filter((f) => (diaIso(f.fin ?? f.inicio) ?? Infinity) < casillas[0].desde).map((f) => barraDe(f.actividad, barras)));
    const sinBarra = barras.filter((b) => !b.pintadas.length && previas.get(b.clave)?.pintadas.length && !cumplidas.has(b));
    if (sinBarra.length) cambios.push(`Estas actividades tenían barra en el original y ya no: ${sinBarra.map((b) => b.nombre).join(", ")}.`);
    cambios.push(...antesDeSuContrato(barras, casillas, previas, antes.casillas));
    const quedan = new Set(barras.map((b) => b.clave));
    const quitadas = antes.barras.filter((b) => b.codigo && !quedan.has(b.clave));
    if (quitadas.length) cambios.push(`Ya no están estas actividades del original: ${quitadas.map((b) => b.nombre).join(", ")}.`);
  }

  if (fechas.length && cronogramas.length) {
    const faltan = fechas.filter((f) => !cronogramas.some((c) => barraDe(f.actividad, c.barras)));
    if (faltan.length) {
      porDeclarar.push(`En el cronograma no están estas actividades de fechas: ${lista(faltan.map((f) => f.actividad))}. Usa su número o su nombre exacto.`);
      sinComprobar.push(`No comprobé las fechas de ${lista(faltan.map((f) => f.actividad))}: con ese nombre no están en el cronograma.`);
    }
    // En un libro con varias versiones, las fechas son de la que cambió: basta con que cuadren en una.
    const porHoja = cronogramas.map((c) => barrasFueraDeFecha(fechas, c.barras, c.casillas));
    problemas.push(...porHoja.reduce((mejor, p) => (p.length < mejor.length ? p : mejor)));
  } else if (seMovio) {
    porDeclarar.push("Cambiaste las barras de un cronograma sin declarar fechas. Pon en fechas la actividad y el inicio o el fin que dio el equipo, para comprobar que las barras lleguen ahí.");
    sinComprobar.push("Las barras del cronograma cambiaron y no comprobé que lleguen a las fechas que dio el equipo.");
  }

  return { problemas: recortar([...new Set(problemas)]), porDeclarar, sinComprobar, cambios: recortar(cambios) };
}
