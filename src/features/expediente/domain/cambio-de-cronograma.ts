import { diaEnColombia, sumarDiasHabiles } from "@/lib/dias-habiles";
import type { Quedo } from "./fechas-en-textos";
import {
  apenasTocaElMes,
  barraDe,
  barrasDe,
  calendarioDe,
  casillaDe,
  DIA,
  diaIso,
  esMarca,
  fechaLarga,
  finDelPlazo,
  mesesDe,
  partirMes,
  soloActividades,
  type Barra,
  type Calendario,
  type Casilla,
  type Hoja,
  type MesDeHoja,
} from "./lectura-de-cronograma";

/**
 * Correr las barras de un cronograma de Excel a partir de fechas. Hugo dice qué
 * se movió y el código calcula lo demás: cuando lo pensaba él, actividad por
 * actividad, se le iba el turno y las barras quedaban cortas
 * (docs/incidentes/2026-12-turno-largo-perdido-a-los-300-segundos.md).
 */

/** Los días que cubre una barra, los dos incluidos. */
type Tramo = { desde: number; hasta: number };

const letra = (columna: number): string => (columna >= 26 ? letra(Math.floor(columna / 26) - 1) : "") + String.fromCharCode(65 + (columna % 26));
const celdaDe = (fila: number, columna: number) => `${letra(columna)}${fila + 1}`;
const iso = (dia: number) => new Date(dia).toISOString().slice(0, 10);

/** Las barras de una actividad en fechas. Una que se repite, como un informe mensual, tiene varias. */
function tramosDe(barra: Barra, casillas: readonly Casilla[]): Tramo[] {
  return barra.pintadas.reduce<Tramo[]>((tramos, i, k) => {
    if (k > 0 && barra.pintadas[k - 1] === i - 1) tramos.at(-1)!.hasta = casillas[i].hasta;
    else tramos.push({ desde: casillas[i].desde, hasta: casillas[i].hasta });
    return tramos;
  }, []);
}

type Leido = { hoja: Hoja; calendario: Calendario; barras: Barra[] };

/** Los cronogramas con barras de un libro, o el de la hoja que se pide. */
export function cronogramasDe(hojas: readonly Hoja[]): Leido[] {
  return hojas.flatMap((hoja) => {
    const calendario = calendarioDe(hoja);
    const barras = calendario ? soloActividades(barrasDe(hoja, calendario)) : [];
    return calendario && barras.some((b) => b.pintadas.length) ? [{ hoja, calendario, barras }] : [];
  });
}

/** Los que `planearCambio` sabe correr: las semanas rotuladas con el día en que empiezan van con código. */
const seCorren = (hojas: readonly Hoja[]) => cronogramasDe(hojas).filter((c) => !c.calendario.conFechas);

export const hayCronogramaQueCorrer = (hojas: readonly Hoja[]) => seCorren(hojas).length > 0;

/**
 * Las hojas de un Excel hecho con código que son un cronograma con las mismas
 * actividades de su original y otras fechas: lo mismo que hace cambiarCronograma.
 * Si le agregaron o le quitaron actividades, eso solo se puede con código.
 */
export function corridosConCodigo(nuevo: readonly Hoja[], originales: readonly (readonly Hoja[])[]): string[] {
  const previos = originales.flatMap(seCorren);
  const claves = (c: Leido) => c.barras.map((b) => b.clave).sort().join("|");
  const fechas = (c: Leido) => new Map(c.barras.map((b) => [b.clave, enTexto(tramosDe(b, c.calendario.casillas))]));
  return seCorren(nuevo).flatMap((c) => {
    const iguales = previos.filter((p) => claves(p) === claves(c));
    // Un libro con varias versiones del cronograma: basta con que esté igual a una.
    const movido = iguales.length > 0 && iguales.every((p) => { const antes = fechas(p); return [...fechas(c)].some(([clave, f]) => antes.get(clave) !== f); });
    return movido ? [c.hoja.nombre] : [];
  });
}

const MAX_OTROS_TEXTOS = 60;

/** Un cronograma como lo lee Hugo: una línea por actividad, con su fila, sus textos y sus fechas. */
export function describirCronograma({ hoja, calendario, barras }: Leido) {
  const { casillas, fila } = calendario;
  const deActividad = new Set(barras.map((b) => b.fila));
  const antes = casillas[0].columna;
  const actividades = barras.map((b) => {
    const textos = hoja.filas[b.fila].slice(0, antes).flatMap((c, i) => (c.texto ? [`${celdaDe(b.fila, i)}: ${c.texto}`] : []));
    const tramos = tramosDe(b, casillas).map((t) => `${iso(t.desde)} a ${iso(t.hasta)}`);
    return `${textos.join(" | ")} | barra: ${tramos.length > 3 ? `${tramos.length} casillas sueltas, de ${tramos[0].slice(0, 10)} a ${tramos.at(-1)!.slice(-10)}` : tramos.join(", ") || "sin barra"}`;
  });
  // Los títulos, las notas y las convenciones: pueden quedar falsos al mover las fechas.
  const otros = hoja.filas.flatMap((celdas, f) =>
    deActividad.has(f) || f === fila || f === fila + 1 ? [] : celdas.flatMap((c, i) => (c.texto && !/^\d{1,3}$/.test(c.texto) ? [`${celdaDe(f, i)}: ${c.texto}`] : [])),
  );
  return {
    hoja: hoja.nombre,
    calendario: `de ${iso(casillas[0].desde).slice(0, 7)} a ${iso(casillas.at(-1)!.desde).slice(0, 7)}, en ${calendario.meses.length} meses y ${casillas.length} casillas`,
    actividades,
    otrosTextos: otros.slice(0, MAX_OTROS_TEXTOS),
    ...(otros.length > MAX_OTROS_TEXTOS && { faltan: `${otros.length - MAX_OTROS_TEXTOS} textos más que no son actividades.` }),
  };
}

/** Meses y días que se corre algo. */
type Corrida = { meses: number; dias: number };

function sumarMeses(dia: number, meses: number): number {
  const d = new Date(dia);
  const [ano, mes] = [d.getUTCFullYear(), d.getUTCMonth() + meses];
  return Math.min(Date.UTC(ano, mes, d.getUTCDate()), Date.UTC(ano, mes + 1, 0));
}

/** De un día a otro: primero los meses completos y luego los días que sobran. */
function corridaEntre(antes: number, ahora: number): Corrida {
  const [a, b] = [new Date(antes), new Date(ahora)];
  let meses = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  if (sumarMeses(antes, meses) > ahora) meses--;
  return { meses, dias: Math.round((ahora - sumarMeses(antes, meses)) / DIA) };
}

const correrDia = (dia: number, { meses, dias }: Corrida) => sumarMeses(dia, meses) + dias * DIA;

/** Se corre el día siguiente al fin y se le quita uno: así un mes sigue siendo un mes aunque cambie de largo. */
const correrTramo = ({ desde, hasta }: Tramo, c: Corrida): Tramo => ({ desde: correrDia(desde, c), hasta: Math.max(correrDia(desde, c), correrDia(hasta + DIA, c) - DIA) });

export type CambioDeCronograma = {
  hoja?: string;
  /** Las que tienen fecha dada por el equipo. Con solo el inicio o el fin se conserva la duración. */
  actividades: readonly { actividad: string; inicio?: string; fin?: string }[];
  /** Las que mueve Hugo por su cuenta porque corridas quedarían mal. Aparte, para que el equipo sepa que esa fecha no la dio. */
  ajustes?: readonly { actividad: string; inicio?: string; fin?: string; motivo: string }[];
  /**
   * La actividad que arrastra a las demás: se corren lo mismo que ella. Sin esto, las demás no cambian de fecha.
   * Con «las que siguen», el código deja quietas las que iban antes que ella.
   */
  correrDemasCon?: { actividad: string; cuales: "todas" | "las que siguen" };
  /** Si ya se avisó que otra fecha del equipo pide una corrida distinta y aun así es esa. */
  arrastreConfirmado?: boolean;
  /** Las que no se corren con las demás. */
  dejarIgual?: readonly string[];
  /** AAAA-MM */
  primerMes?: string;
  /** Plazos en días hábiles que se cuentan desde una fecha. */
  plazos?: readonly { actividad: string; diasHabiles: number; desde: string }[];
};

/** Lo que hace el script en la hoja. Las columnas van desde 1, como en openpyxl. */
export type InstruccionesDeCronograma = {
  hoja: string;
  /** La celda de cada mes que ya existe, con el mes que le toca. */
  meses: { fila: number; columna: number; ano: number; mes: number }[];
  /** Los meses que se agregan al final, con la forma del último. */
  agregar: { desde: number; hasta: number; meses: { ano: number; mes: number }[] } | null;
  columnas: number[];
  /**
   * `vacia` es una casilla sin barra de la misma fila, o null si las barras son marcas y el color no se toca.
   * `marcadas` son las que tienen una X y `modelo`, una casilla de la barra original.
   */
  filas: { fila: number; vacia: number | null; marcadas: number[]; barras: { columnas: number[]; modelo: { fila: number; columna: number; marca: boolean } }[] }[];
};

type Resultado =
  /** `conCodigo` si este cronograma no se puede cambiar aquí y va con ejecutarCodigo. */
  | { error: string; conCodigo?: true }
  | {
      instrucciones: InstruccionesDeCronograma;
      /** El primer y el último día de cada actividad con barra, para las notas. */
      quedaron: Quedo[];
      /** Lo que quedó, una línea por actividad. */
      fechas: string[];
      /** Actividades que quedan antes del primer mes: sin barra. */
      antesDelCalendario: string[];
      /** Empiezan antes del primer mes que se pidió: su barra saldría cortada o no saldría. */
      cortadas: string[];
      /** Las que el código dejó quietas porque iban antes que la que arrastra. */
      seQuedaron: string[];
      /** Terminan en los primeros días de un mes que no se pintó. */
      finSinPintar: string[];
      /** Textos dentro del calendario, que no se mueven con la barra. */
      textosQuietos: string[];
      /** Terminan antes de hoy y su fecha la puso la cuenta, no el equipo. */
      yaPasaron: string[];
      plazos: string[];
      /** Las fechas que puso Hugo y no las que salían de la cuenta. */
      ajustadas: string[];
    };

/** Un mes tiene entre 28 y 31 días y el cronograma lo dibuja en cuatro semanas: tres días no son otra duración. */
const HOLGURA_DIAS = 3;

/** Con más meses que estos hay un año mal escrito. */
const MAX_MESES = 60;

/** Las casillas de un calendario con la misma forma que empieza en otro mes, alargado hasta donde haga falta. */
function calendarioDesde(meses: readonly MesDeHoja[], primero: { ano: number; mes: number }, hasta: number) {
  const ultimo = meses.at(-1)!;
  const partes: MesDeHoja[] = [];
  for (let i = 0; i < MAX_MESES; i++) {
    const inicio = new Date(Date.UTC(primero.ano, primero.mes + i, 1));
    if (i >= meses.length && inicio.getTime() > hasta) break;
    const forma = meses[i] ?? { ...ultimo, columnas: ultimo.columnas.map((c) => c + ultimo.columnas.length * (i - meses.length + 1)) };
    partes.push({ ...forma, ano: inicio.getUTCFullYear(), mes: inicio.getUTCMonth() });
  }
  const casillas = partes.map(partirMes);
  return casillas.every((c) => c !== null) ? { partes, casillas: casillas.flat() } : null;
}

/**
 * Las casillas que toca una barra. La que era una sola casilla, como un informe
 * mensual, sigue siendo una: la que más días le cubre. Si no, al correrse a
 * mitad de semana se vería del doble.
 */
function casillasDe(t: Tramo, casillas: readonly Casilla[], deUna: boolean): Casilla[] {
  const tocadas = casillas.filter((c) => c.desde <= t.hasta && c.hasta >= t.desde);
  const dias = (c: Casilla) => Math.min(c.hasta, t.hasta) - Math.max(c.desde, t.desde);
  return deUna && tocadas.length > 1 ? [tocadas.reduce((a, b) => (dias(b) > dias(a) ? b : a))] : tocadas;
}

const enTexto = (tramos: readonly Tramo[]) => (tramos.length ? `${iso(tramos[0].desde)} a ${iso(tramos.at(-1)!.hasta)}` : "sin barra");

/** Calcula las fechas nuevas de todas las actividades y qué casillas les tocan. */
export function planearCambio(hojas: readonly Hoja[], cambio: CambioDeCronograma, ahora: Date): Resultado {
  const leidos = cronogramasDe(hojas);
  const leido = cambio.hoja ? leidos.find((l) => l.hoja.nombre.trim() === cambio.hoja!.trim()) : leidos[0];
  if (!leido) {
    return leidos.length
      ? { error: `La hoja «${cambio.hoja}» no tiene un cronograma con barras. Las que sí: ${leidos.map((l) => `«${l.hoja.nombre}»`).join(", ")}.` }
      : { error: "No encontré un cronograma con los meses y su año en el encabezado y las barras pintadas o marcadas con X en las celdas. Cámbialo con ejecutarCodigo.", conCodigo: true };
  }
  const { hoja, calendario, barras } = leido;
  if (calendario.conFechas) return { error: "Las semanas de este cronograma van rotuladas con el día en que empiezan. Cámbialo con ejecutarCodigo.", conCodigo: true };

  const pedidas = new Map<Barra, CambioDeCronograma["actividades"][number]>();
  const dadas = [...(cambio.ajustes ?? []), ...cambio.actividades];
  const nombradas = [...dadas.map((a) => a.actividad), ...(cambio.dejarIgual ?? []), ...(cambio.correrDemasCon ? [cambio.correrDemasCon.actividad] : [])];
  const noEstan = [...new Set(nombradas.filter((n) => !barraDe(n, barras)))];
  if (noEstan.length) return { error: `En la hoja «${hoja.nombre}» no están estas actividades: ${noEstan.map((n) => `«${n}»`).join(", ")}. Usa su número o su nombre exacto.` };
  for (const a of dadas) {
    const [inicio, fin] = [diaIso(a.inicio), diaIso(a.fin)];
    if (inicio === null && fin === null) return { error: `Falta el inicio o el fin de «${a.actividad}».` };
    if (inicio !== null && fin !== null && fin < inicio) return { error: `«${a.actividad}» termina antes de empezar.` };
    pedidas.set(barraDe(a.actividad, barras)!, a);
  }

  /** Cuánto se corre una actividad con fecha dada, según lo que ocupaba. */
  const corridaDe = (b: Barra): Corrida | null => {
    const a = pedidas.get(b);
    const tramos = tramosDe(b, calendario.casillas);
    if (!a || !tramos.length) return null;
    return a.inicio ? corridaEntre(tramos[0].desde, diaIso(a.inicio)!) : corridaEntre(tramos.at(-1)!.hasta + DIA, diaIso(a.fin)! + DIA);
  };
  /** Lo que se corrió el final. Si no es lo mismo que el inicio, la actividad cambió de duración. */
  const corridaDelFin = (b: Barra): Corrida | null => {
    const [fin, tramos] = [diaIso(pedidas.get(b)?.fin), tramosDe(b, calendario.casillas)];
    return fin !== null && tramos.length ? corridaEntre(tramos.at(-1)!.hasta + DIA, fin + DIA) : corridaDe(b);
  };
  const parecidas = (a: Corrida | null, b: Corrida | null) => a !== null && b !== null && Math.abs((a.meses - b.meses) * 30 + a.dias - b.dias) <= HOLGURA_DIAS;
  const conservaDuracion = (b: Barra) => parecidas(corridaDe(b), corridaDelFin(b));
  const ancla = cambio.correrDemasCon ? barraDe(cambio.correrDemasCon.actividad, barras)! : null;
  // Dos fechas del equipo pueden pedir corridas distintas: una contratación que era de tres semanas y la ejecución de
  // catorce meses que le sigue. Lo demás va con la más larga. Corrido con la firma, todo quedaba tres semanas tarde.
  const delEquipo = new Set(cambio.actividades.map((a) => barraDe(a.actividad, barras)!));
  if (ancla && !cambio.arrastreConfirmado) {
    const mayor = [...delEquipo].filter((b) => b !== ancla && conservaDuracion(b)).sort((a, b) => b.pintadas.length - a.pintadas.length)[0];
    const otra = mayor && !parecidas(corridaDe(ancla), corridaDe(mayor)) && (mayor.pintadas.length > ancla.pintadas.length || !conservaDuracion(ancla));
    if (otra) {
      return { error: `${ancla.nombre} y ${mayor.nombre} no se corren lo mismo. Si lo demás va con ${ancla.nombre}, se separa de ${mayor.nombre}, que es más larga. Pon esa en correrDemasCon. Si el equipo pidió que fuera con ${ancla.nombre}, repite la llamada igual.` };
    }
  }
  // Si es la única, lo que sigue depende de cuándo termina.
  const arrastre = ancla && (conservaDuracion(ancla) ? corridaDe(ancla) : corridaDelFin(ancla));
  if (ancla && !arrastre) return { error: `${ancla.nombre} va en correrDemasCon: necesita su fecha en actividades y una barra en el original.` };
  const iguales = new Set((cambio.dejarIgual ?? []).map((n) => barraDe(n, barras)!));

  const deAncla = ancla ? tramosDe(ancla, calendario.casillas) : [];
  const soloCambioElFin = ancla !== null && parecidas(corridaDe(ancla), { meses: 0, dias: 0 }) && !conservaDuracion(ancla);
  /**
   * Si iba después que la que arrastra. Cuando esa solo se alarga o se acorta,
   * lo que depende de su final es lo que terminaba con ella o después.
   */
  const sigue = (b: Barra) => {
    const [suyos, inicio] = [tramosDe(b, calendario.casillas), deAncla[0]?.desde];
    if (cambio.correrDemasCon?.cuales === "todas" || !suyos.length || inicio === undefined) return true;
    return soloCambioElFin ? suyos[0].desde > inicio && suyos.at(-1)!.hasta >= deAncla.at(-1)!.hasta : suyos[0].desde >= inicio;
  };
  const seCorre = (b: Barra) => !!arrastre && !iguales.has(b) && sigue(b);

  const nuevas = barras.map((b) => {
    const tramos = tramosDe(b, calendario.casillas);
    const a = pedidas.get(b);
    if (!a) return { b, tramos: arrastre && seCorre(b) ? tramos.map((t) => correrTramo(t, arrastre)) : tramos };
    const [inicio, fin] = [diaIso(a.inicio), diaIso(a.fin)];
    if (inicio !== null && fin !== null) return { b, tramos: [{ desde: inicio, hasta: fin }] };
    const meses = mesesDe(b.actividad);
    if (inicio !== null && meses && tramos.length <= 1) return { b, tramos: [{ desde: inicio, hasta: finDelPlazo(inicio, meses) }] };
    if (!tramos.length) return { b, tramos: [{ desde: (inicio ?? fin)!, hasta: (inicio ?? fin)! }] };
    return { b, tramos: tramos.map((t) => correrTramo(t, corridaDe(b)!)) };
  });

  const ajustadas = (cambio.ajustes ?? []).flatMap((a) => {
    const b = barraDe(a.actividad, barras)!;
    if (delEquipo.has(b)) return [];
    const corridos = tramosDe(b, calendario.casillas).map((t) => (arrastre && seCorre(b) ? correrTramo(t, arrastre) : t));
    const quedo = nuevas.find((n) => n.b === b)!.tramos;
    if (enTexto(quedo) === enTexto(corridos)) return [];
    return [`${b.nombre}: ${enTexto(quedo)}. Al correrse daba ${enTexto(corridos)}. ${a.motivo}`];
  });

  const [ano, mes] = cambio.primerMes?.split("-").map(Number) ?? [];
  const original = calendario.meses[0];
  const inicioOriginal = Date.UTC(original.ano, original.mes, 1);
  // Sin primer mes, el calendario se corre con las demás. Empieza antes si una fecha dada cabía en el original o si
  // cortaría una barra. Un hecho anterior que dio el equipo no lo alarga: queda sin barra.
  const caben = nuevas.flatMap(({ b, tramos }) => tramos.filter((t) => t.desde >= inicioOriginal || b === ancla || !pedidas.has(b)));
  const desdeLasBarras = Math.min(arrastre && cambio.correrDemasCon?.cuales === "todas" ? sumarMeses(inicioOriginal, arrastre.meses) : inicioOriginal, ...caben.map((t) => t.desde));
  const automatico = new Date(
    nuevas.flatMap(({ tramos }) => tramos).sort((a, b) => b.desde - a.desde).reduce((abre, t) => (t.desde < abre && t.hasta >= abre ? t.desde : abre), desdeLasBarras),
  );
  const primero = ano ? { ano, mes: mes - 1 } : { ano: automatico.getUTCFullYear(), mes: automatico.getUTCMonth() };
  // En un calendario de una columna por mes, el que apenas se toca al final no se pinta, salvo que el equipo haya dado ese fin.
  const porMeses = calendario.meses.every((m) => m.columnas.length === 1);
  const aPintar = (b: Barra, t: Tramo): Tramo => {
    const mes = new Date(t.hasta);
    const primeroDeMes = Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth(), 1);
    const toca = { columna: 0, nombre: "", desde: primeroDeMes, hasta: sumarMeses(primeroDeMes, 1) - DIA };
    return porMeses && !pedidas.get(b)?.fin && t.desde < primeroDeMes && apenasTocaElMes(toca, t.hasta) ? { desde: t.desde, hasta: primeroDeMes - DIA } : t;
  };
  const ultimoDia = Math.max(...nuevas.flatMap(({ b, tramos }) => tramos.map((t) => aPintar(b, t).hasta)));
  const nuevo = calendarioDesde(calendario.meses, primero, ultimoDia);
  if (!nuevo) return { error: "No pude leer cómo están partidas las semanas de este cronograma. Cámbialo con ejecutarCodigo.", conCodigo: true };
  if (casillaDe(nuevo.casillas, ultimoDia) === undefined && ultimoDia >= nuevo.casillas[0].desde) return { error: `Hay una actividad que termina el ${fechaLarga(ultimoDia)}, demasiado lejos del primer mes. Revisa los años.` };

  const agregados = nuevo.partes.slice(calendario.meses.length);
  const ultimaColumna = calendario.casillas.at(-1)!.columna;
  if (agregados.length && hoja.filas.some((f) => f.slice(ultimaColumna + 1).some((c) => c.texto || c.color))) {
    return { error: `Faltan ${agregados.length} meses al final y a la derecha del calendario hay otras columnas. Empieza el calendario más tarde con primerMes, o cámbialo con ejecutarCodigo.`, conCodigo: true };
  }

  const modeloDe = (fila: number, columna: number) => ({ fila: fila + 1, columna: columna + 1, marca: esMarca(hoja.filas[fila][columna]?.texto) });
  const [abre, hoy] = [nuevo.casillas[0].desde, diaEnColombia(ahora).getTime()];
  const filas = nuevas.flatMap(({ b, tramos }) => {
    if (!b.pintadas.length && !pedidas.has(b)) return [];
    const originales = tramosDe(b, calendario.casillas);
    const pintadas = new Set(b.pintadas);
    const vacia = calendario.casillas.find((_, i) => !pintadas.has(i));
    const marcada = (fila: number, columna: number) => esMarca(hoja.filas[fila][columna]?.texto);
    // Sin barra en el original se copia el color de la primera que haya.
    const conColor = b.pintadas.length ? b : barras.find((x) => x.pintadas.length)!;
    return [{
      fila: b.fila + 1,
      vacia: b.sinColor || !vacia ? null : vacia.columna + 1,
      marcadas: calendario.casillas.filter((c) => marcada(b.fila, c.columna)).map((c) => c.columna + 1),
      barras: tramos.map((t, k) => ({
        columnas: casillasDe(aPintar(b, t), nuevo.casillas, !pedidas.has(b) && calendario.casillas.some((c) => c.desde === originales[k]?.desde && c.hasta === originales[k].hasta)).map((c) => c.columna + 1),
        // Cada barra de la fila puede tener su color.
        modelo: modeloDe(conColor.fila, (calendario.casillas.find((c) => conColor === b && c.desde === originales[k]?.desde) ?? calendario.casillas[conColor.pintadas[0]]).columna),
      })).filter((x) => x.columnas.length),
    }];
  });
  const cortadas = nuevas.filter(({ b, tramos }) => tramos.some((t) => t.desde < abre && t.hasta >= abre) || (ano && !delEquipo.has(b) && tramos.length && tramos.at(-1)!.hasta < abre));
  const textosQuietos = filas.flatMap((f) => {
    const [b, columnas] = [barras.find((x) => x.fila === f.fila - 1)!, f.barras.flatMap((x) => x.columnas)];
    const textos = calendario.casillas.map((c) => hoja.filas[b.fila][c.columna]?.texto).filter((t) => t && !esMarca(t));
    const igual = columnas.join() === b.pintadas.map((i) => calendario.casillas[i].columna + 1).join();
    return textos.length && !igual ? [`${b.nombre}: ${textos.slice(0, 3).map((t) => `«${t}»`).join(", ")}${textos.length > 3 ? ` y ${textos.length - 3} más` : ""}`] : [];
  });

  return {
    instrucciones: {
      hoja: hoja.nombre,
      meses: nuevo.partes.slice(0, calendario.meses.length).map((m) => ({ fila: calendario.fila + 1, columna: m.columnas[0] + 1, ano: m.ano, mes: m.mes + 1 })),
      agregar: agregados.length ? { desde: calendario.meses.at(-1)!.columnas[0] + 1, hasta: ultimaColumna + 1, meses: agregados.map((m) => ({ ano: m.ano, mes: m.mes + 1 })) } : null,
      columnas: nuevo.casillas.map((c) => c.columna + 1),
      filas,
    },
    quedaron: nuevas.flatMap(({ b, tramos }) => (tramos.length ? [{ barra: b, inicio: tramos[0].desde, fin: tramos.at(-1)!.hasta }] : [])),
    fechas: nuevas.filter(({ b, tramos }) => tramos.length || b.pintadas.length).map(({ b, tramos }) => `${b.nombre}: ${enTexto(tramos)}, antes ${enTexto(tramosDe(b, calendario.casillas))}`),
    antesDelCalendario: nuevas.filter(({ tramos }) => tramos.length && tramos.at(-1)!.hasta < abre).map(({ b }) => b.nombre),
    cortadas: cortadas.map(({ b, tramos }) => `${b.nombre}, que va del ${fechaLarga(tramos[0].desde)} al ${fechaLarga(tramos.at(-1)!.hasta)}`),
    seQuedaron: nuevas.filter(({ b, tramos }) => arrastre && tramos.length && !pedidas.has(b) && !iguales.has(b) && !sigue(b)).map(({ b }) => b.nombre),
    finSinPintar: nuevas.flatMap(({ b, tramos }) => tramos.filter((t) => aPintar(b, t) !== t).map((t) => `${b.nombre}, que termina el ${fechaLarga(t.hasta)}`)),
    textosQuietos,
    ajustadas,
    yaPasaron: nuevas.filter(({ b, tramos }) => !delEquipo.has(b) && tramos.length && tramos.at(-1)!.hasta < hoy).map(({ b, tramos }) => `${b.nombre}, hasta el ${fechaLarga(tramos.at(-1)!.hasta)}`),
    plazos: (cambio.plazos ?? []).flatMap((p) => {
      const vence = sumarDiasHabiles(new Date(diaIso(p.desde)!), p.diasHabiles).getTime();
      const suya = nuevas.find(({ b }) => b === barraDe(p.actividad, barras));
      const fin = suya?.tramos.at(-1)?.hasta;
      return [`${suya?.b.nombre ?? `«${p.actividad}»`}: ${p.diasHabiles} días hábiles desde el ${fechaLarga(diaIso(p.desde)!)} vencen el ${fechaLarga(vence)}.${vence < hoy ? " Ya venció." : ""}${fin !== undefined && fin > vence ? ` Su barra termina después, el ${fechaLarga(fin)}.` : ""}`];
    }),
  };
}
