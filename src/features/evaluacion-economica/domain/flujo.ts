import { conceptosRpc, convertirConceptos } from "./clasificacion";
import type { Cronograma, ParametrosEvaluacion, Presupuesto } from "@/db/schema";
import type { Dato, EvaluacionMga, ModeloMga } from "@/db/schema/modelos-mga";
import { nombreDato, type RutaDato } from "@/features/mga/domain/operaciones";
import { calcularPresupuesto, equipoIncompleto, partidaIncompleta } from "@/features/presupuesto/domain/calculo";
import { tramoDe } from "@/features/presupuesto/domain/cronograma";

/**
 * La evaluación económica de la MGA, calculada por el código y no por un
 * modelo de lenguaje (`docs/planes/2026-12-modelo-central-mga.md`, fase 7).
 *
 * - La inversión es el total del presupuesto, repartida por partes iguales en
 *   los meses del cronograma: el año 0 son los doce primeros meses desde la
 *   primera actividad. Sin cronograma, toda va en el año 0.
 * - La operación y el mantenimiento cuestan su costo anual cada año después
 *   del último año de inversión, hasta el horizonte.
 * - Los beneficios, los costos evitados y los ingresos de cada año son
 *   cantidad por valor unitario, en el año del calendario que dice su serie
 *   (el año 0 es `anioInicio`).
 * - Cada concepto pasa a precios cuenta con la RPC de su hoja y se
 *   descuenta con la tasa social de descuento de los parámetros elegidos.
 *
 * Nada se guarda: cambia una cifra y el resultado cambia con ella.
 */

/** Lo que el cálculo usa de una fila de `parametros_evaluacion`. */
export type Parametros = Pick<ParametrosEvaluacion, "codigo" | "nombre" | "tasaDescuento" | "rpcEstandar" | "fuente"> & Partial<Pick<ParametrosEvaluacion, "catalogos" | "piloto">>;

export type InsumosEvaluacion = {
  modelo: ModeloMga;
  presupuesto: Presupuesto | null;
  cronograma: Cronograma | null;
  /** Los parámetros que eligió el modelo, o null si no eligió o el código no está cargado. */
  parametros: Parametros | null;
};

/** Un año del flujo, a precios cuenta. `anio` es null cuando no se fijó el año 0. */
export type FilaFlujo = { periodo: number; anio: number | null; inversion: number; operacion: number; beneficios: number; salvamento: number; neto: number };

export type IndicadoresEvaluacion = {
  /** Valor presente de los costos: inversión más operación, sin restar el salvamento. */
  vpc: number;
  /** Valor presente de los beneficios. Null en costo-eficiencia. */
  vpb: number | null;
  /** Valor presente del salvamento de los activos. Cero si no hay. */
  vps: number;
  /** Valor presente neto: beneficios más salvamento menos costos. Null en costo-eficiencia. */
  vpn: number | null;
  /** Tasa interna de retorno, en fracción. Null si el flujo no cambia de signo o no se encuentra. */
  tir: number | null;
  /** Relación beneficio costo. Null en costo-eficiencia o sin costos. */
  rbc: number | null;
  /** Costo anual equivalente, como lo da la MGA (ver `indicadoresDelFlujo`). */
  cae: number;
  /** Valor presente de los costos por persona de la población objetivo. Null sin población. */
  costoPorBeneficiario: number | null;
};

/** El mismo cálculo con los costos o los beneficios movidos. */
export type Escenario = { nombre: string; vpn: number | null; rbc: number | null; vpc: number; costoPorBeneficiario: number | null };

export type EvaluacionCalculada = {
  estado: "calculada";
  metodo: NonNullable<EvaluacionMga["metodo"]>;
  parametros: Parametros;
  flujo: FilaFlujo[];
  indicadores: IndicadoresEvaluacion;
  sensibilidad: Escenario[];
  /** Las cifras del flujo que nadie respaldó: los supuestos que hay que respaldar antes de radicar. */
  sinRespaldo: string[];
  /** Lo que no entra al cálculo y conviene saber (un beneficio fuera del horizonte). */
  avisos: string[];
};

export type ResultadoEvaluacion = { estado: "incompleta"; faltan: string[] } | EvaluacionCalculada;

/** Los escenarios de sensibilidad: costos 10 % más altos, beneficios 10 % más bajos y los dos. */
export const ESCENARIOS = [
  { nombre: "Costos 10 % más altos", costos: 1.1, beneficios: 1 },
  { nombre: "Beneficios 10 % más bajos", costos: 1, beneficios: 0.9 },
  { nombre: "Costos 10 % más altos y beneficios 10 % más bajos", costos: 1.1, beneficios: 0.9 },
] as const;

const MESES_POR_ANIO = 12;

/** Si al presupuesto le falta alguna cifra para dar su total. */
export function presupuestoSinTotal(presupuesto: Presupuesto): boolean {
  const { componentes, gerencia, interventoria, polizas, encargoFiduciario: fiducia } = presupuesto;
  return (
    componentes.some((c) => c.partidas.some(partidaIncompleta)) ||
    [gerencia, interventoria].some((e) => e !== null && equipoIncompleto(e)) ||
    (polizas !== null && polizas.valor === null) ||
    (fiducia !== null && (fiducia.valorMensual === null || fiducia.meses === null))
  );
}

/** El total del presupuesto repartido por partes iguales en los meses del cronograma, por año desde el año 0. */
export function inversionPorAnio(total: number, cronograma: Cronograma | null): number[] {
  const tramo = cronograma ? tramoDe(cronograma.actividades) : null;
  const meses = tramo?.meses ?? 0;
  if (meses <= 0) return [total];
  const anios = Array.from({ length: Math.ceil(meses / MESES_POR_ANIO) }, () => 0);
  for (let m = 0; m < meses; m++) anios[Math.floor(m / MESES_POR_ANIO)] += total / meses;
  return anios;
}

/** Valor presente de una serie que empieza en el año 0. */
export function valorPresente(serie: readonly number[], tasa: number): number {
  return serie.reduce((suma, x, t) => suma + x / (1 + tasa) ** t, 0);
}

/**
 * La tasa que deja el valor presente neto en cero, buscada entre -99 % y
 * 1.000 %. Null si el flujo no cambia de signo o no hay cruce en ese tramo.
 */
export function tasaInterna(neto: readonly number[]): number | null {
  if (!neto.some((x) => x > 0) || !neto.some((x) => x < 0)) return null;
  const vpn = (r: number) => valorPresente(neto, r);
  let anterior = -0.99;
  let vAnterior = vpn(anterior);
  for (let r = -0.98; r <= 10; r = Math.round((r + 0.01) * 100) / 100) {
    const v = vpn(r);
    if (vAnterior === 0) return anterior;
    if (Math.sign(v) !== Math.sign(vAnterior)) {
      let [a, b, va] = [anterior, r, vAnterior];
      for (let i = 0; i < 100; i++) {
        const m = (a + b) / 2;
        const vm = vpn(m);
        if (Math.sign(vm) === Math.sign(va)) [a, va] = [m, vm];
        else b = m;
      }
      return (a + b) / 2;
    }
    [anterior, vAnterior] = [r, v];
  }
  return null;
}

/** Costo anual equivalente de un valor presente en `n` años. */
export function costoAnualEquivalente(vpc: number, tasa: number, n: number): number {
  if (n <= 0) return vpc;
  if (tasa === 0) return vpc / n;
  const f = (1 + tasa) ** n;
  return (vpc * tasa * f) / (f - 1);
}

/**
 * Los indicadores de decisión con las fórmulas de la MGA Web, deducidas de
 * cinco MGA impresas de proyectos OxI (`flujo.test.ts` las reproduce):
 *
 * - El valor presente de los costos no resta el salvamento, y de él salen el
 *   costo por beneficiario y la relación beneficio costo.
 * - La relación beneficio costo suma el salvamento a los beneficios,
 *   descontado un año más que en el valor presente neto.
 * - El costo anual equivalente es el valor presente neto repartido en todos
 *   los periodos del flujo, contando el 0.
 *
 * Las cinco son de costo-beneficio y sin costo de operación. En
 * costo-eficiencia no hay con qué contrastar: el costo anual equivalente
 * reparte los costos menos el salvamento en los años del horizonte.
 */
export function indicadoresDelFlujo(
  flujo: readonly Pick<FilaFlujo, "inversion" | "operacion" | "beneficios" | "salvamento">[],
  { metodo, tasa, poblacion, factores = { costos: 1, beneficios: 1 } }: { metodo: NonNullable<EvaluacionMga["metodo"]>; tasa: number; poblacion: number | null; factores?: { costos: number; beneficios: number } },
): IndicadoresEvaluacion {
  const conFactores = flujo.map((f) => ({ costos: (f.inversion + f.operacion) * factores.costos, beneficios: f.beneficios * factores.beneficios, salvamento: f.salvamento * factores.costos }));
  const vpc = valorPresente(conFactores.map((f) => f.costos), tasa);
  const vps = valorPresente(conFactores.map((f) => f.salvamento), tasa);
  const costoPorBeneficiario = poblacion ? vpc / poblacion : null;
  if (metodo === "costo_eficiencia") {
    return { vpc, vpb: null, vps, vpn: null, tir: null, rbc: null, cae: costoAnualEquivalente(vpc - vps, tasa, flujo.length - 1), costoPorBeneficiario };
  }
  const vpb = valorPresente(conFactores.map((f) => f.beneficios), tasa);
  const vpn = vpb + vps - vpc;
  return {
    vpc,
    vpb,
    vps,
    vpn,
    tir: tasaInterna(conFactores.map((f) => f.beneficios + f.salvamento - f.costos)),
    rbc: vpc <= 0 ? null : (vpb + vps / (1 + tasa)) / vpc,
    cae: costoAnualEquivalente(vpn, tasa, flujo.length),
    costoPorBeneficiario,
  };
}

const sinRespaldo = (d: Dato<unknown>) => d.valor !== null && d.respaldo.tipo === "sin_respaldo";

/** Calcula la evaluación, o dice qué falta para calcularla. */
export function evaluarProyecto({ modelo, presupuesto, cronograma, parametros }: InsumosEvaluacion): ResultadoEvaluacion {
  const { metodo, anioInicio, horizonteAnios: n, parametros: codigo } = modelo.evaluacion;
  const faltan: string[] = [];
  if (!metodo) faltan.push("el método de evaluación (costo-beneficio o costo-eficiencia)");
  if (n === null) faltan.push("el horizonte de evaluación, en años");
  if (metodo === "costo_beneficio" && anioInicio === null) faltan.push("el año 0 del flujo, para ubicar los beneficios");
  if (!codigo) faltan.push("los parámetros del DNP con que se calcula");
  else if (!parametros) faltan.push(`los parámetros ${codigo}, que no están cargados`);
  if (!presupuesto) faltan.push("el presupuesto");
  else if (presupuestoSinTotal(presupuesto)) faltan.push("el total del presupuesto: tiene partidas o costos sin precio o cantidad");

  const prep = modelo.preparacion;
  if (!prep.operacion) faltan.push("quién opera y mantiene, con su costo anual (cero si no cuesta)");
  else if (prep.operacion.costoAnual.valor === null) faltan.push("el costo anual de operación y mantenimiento (cero si no cuesta)");

  const poblacion = modelo.identificacion.poblacion.objetivo.valor;
  if (metodo === "costo_eficiencia" && poblacion === null) faltan.push("la población objetivo, para el costo por beneficiario");

  const avisos: string[] = [];
  const duracion = inversionPorAnio(0, cronograma).length;
  const conversion = parametros?.catalogos && n !== null
    ? convertirConceptos(conceptosRpc(modelo, presupuesto, parametros.catalogos), parametros.catalogos, Math.max(0, n + 1 - duracion))
    : null;
  if (conversion) faltan.push(...conversion.faltan);
  if (parametros && !parametros.catalogos && parametros.rpcEstandar == null) faltan.push("el catálogo RPC");
  if (parametros?.piloto) avisos.push("Piloto para proyectos generales. Contrastar con la MGA Web antes de radicar.");
  let beneficios: number[] | null = null;
  if (metodo === "costo_beneficio" && n !== null && anioInicio !== null) {
    const delHorizonte = beneficiosPorAnio(modelo, anioInicio, n, conversion?.beneficios);
    beneficios = delHorizonte.serie;
    avisos.push(...delHorizonte.avisos);
    if (delHorizonte.faltan.length > 0) faltan.push(...delHorizonte.faltan);
    else if (!delHorizonte.alguno) faltan.push("los beneficios, costos evitados o ingresos del proyecto en los años del horizonte");
  }

  if (!metodo || n === null || !parametros || !presupuesto || faltan.length > 0) return { estado: "incompleta", faltan };

  const rpc = parametros.rpcEstandar ?? 1;
  const inversiones = inversionPorAnio(conversion?.inversion ?? calcularPresupuesto(presupuesto).total * rpc, cronograma);
  if (duracion > n + 1) {
    return { estado: "incompleta", faltan: [`un horizonte de al menos ${duracion - 1} años: la inversión dura ${duracion} años`] };
  }

  const r = parametros.tasaDescuento;
  const costoAnual = prep.operacion!.costoAnual.valor!;
  const flujo: FilaFlujo[] = Array.from({ length: n + 1 }, (_, t) => {
    const inversion = inversiones[t] ?? 0;
    const operacion = t >= duracion ? (conversion?.operacion ?? costoAnual * rpc) : 0;
    const beneficio = (beneficios?.[t] ?? 0) * (conversion ? 1 : rpc);
    const salvamento = t === n ? conversion?.salvamento ?? 0 : 0;
    return { periodo: t, anio: anioInicio === null ? null : anioInicio + t, inversion, operacion, beneficios: beneficio, salvamento, neto: beneficio + salvamento - inversion - operacion };
  });

  const calcular = (costos: number, beneficios: number) => indicadoresDelFlujo(flujo, { metodo, tasa: r, poblacion, factores: { costos, beneficios } });
  const indicadores = calcular(1, 1);
  const sensibilidad = ESCENARIOS.filter((e) => metodo === "costo_beneficio" || e.beneficios === 1).map((e) => {
    const { vpc, vpn, rbc, costoPorBeneficiario } = calcular(e.costos, e.beneficios);
    return { nombre: e.nombre, vpc, vpn, rbc, costoPorBeneficiario };
  });

  return { estado: "calculada", metodo, parametros, flujo, indicadores, sensibilidad, sinRespaldo: supuestosSinRespaldo(modelo, anioInicio, n), avisos };
}

/**
 * Los beneficios de cada año del flujo, con su RPC cuando hay catálogo, con las cifras
 * vacías dentro del horizonte (`faltan`) y los años que quedan fuera (`avisos`).
 * `alguno`: si alguna cifra del horizonte tiene valor.
 */
function beneficiosPorAnio(modelo: ModeloMga, anioInicio: number, n: number, factores?: Map<string, number>) {
  const serie = Array.from({ length: n + 1 }, () => 0);
  const faltan: string[] = [];
  const avisos: string[] = [];
  let alguno = false;
  for (const b of modelo.preparacion.beneficios) {
    const fuera: number[] = [];
    for (const s of b.serie) {
      const t = s.anio - anioInicio;
      if (t < 0 || t > n) {
        fuera.push(s.anio);
        continue;
      }
      if (s.cantidad.valor === null || s.valorUnitario.valor === null) {
        faltan.push(`la cantidad y el valor unitario de "${b.descripcion}" en ${s.anio}`);
        continue;
      }
      serie[t] += s.cantidad.valor * s.valorUnitario.valor * (factores?.get("beneficio:" + b.id) ?? 1);
      alguno = true;
    }
    if (fuera.length > 0) avisos.push(`"${b.descripcion}" en ${fuera.join(", ")} queda fuera del horizonte y no entra al flujo.`);
  }
  return { serie, faltan, avisos, alguno };
}

/** Las cifras que entran al flujo sin respaldo: el costo de operación y, en costo-beneficio, los beneficios del horizonte. */
function supuestosSinRespaldo(modelo: ModeloMga, anioInicio: number | null, n: number): string[] {
  const rutas: RutaDato[] = [];
  const operacion = modelo.preparacion.operacion;
  if (operacion && sinRespaldo(operacion.costoAnual)) rutas.push({ dato: "costo_operacion" });
  if (modelo.evaluacion.metodo === "costo_beneficio" && anioInicio !== null) {
    for (const b of modelo.preparacion.beneficios) {
      for (const s of b.serie) {
        if (s.anio < anioInicio || s.anio > anioInicio + n) continue;
        if (sinRespaldo(s.cantidad)) rutas.push({ dato: "beneficio_cantidad", id: b.id, anio: s.anio });
        if (sinRespaldo(s.valorUnitario)) rutas.push({ dato: "beneficio_valor", id: b.id, anio: s.anio });
      }
    }
  }
  return rutas.map((ruta) => nombreDato(modelo, ruta) ?? "");
}
