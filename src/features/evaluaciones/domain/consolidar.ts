import type {
  DiscrepanciaVeredicto,
  RespuestaComprobacion,
  RiesgoEvaluacion,
  SeveridadRiesgo,
  Veredicto,
  VotosVeredicto,
} from "@/db/schema";
import { accionPorComprobaciones, justificacionPorComprobaciones, veredictoPorComprobaciones } from "./comprobaciones";
import type { ResultadoSalida, SalidaEvaluador } from "../schemas";

/**
 * Veces que el agente evalúa el mismo expediente. Un modelo no da siempre el
 * mismo veredicto ante la misma entrada (ni con temperatura 0): con tres
 * corridas, cada requisito queda con el de la mayoría y los que no coinciden
 * se marcan para revisión humana.
 */
export const CORRIDAS_POR_EVALUACION = 3;

/**
 * Versión de cómo se arma el resultado a partir de las corridas (esta
 * consolidación y `aplicarComprobaciones`). Entra en la huella de la
 * evaluación: subirla al cambiar esa lógica hace que "Volver a evaluar" no
 * responda "sin cambios" con un resultado armado con la regla anterior.
 */
export const VERSION_CONSOLIDACION = 2;

/** De más a menos exigente: en un empate gana el que pide más revisión. */
const RIGOR: readonly Veredicto[] = ["no_cumple", "parcial", "cumple", "no_aplica"];

/** De más a menos exigente: en un empate gana la respuesta que pide más revisión. */
const RIGOR_RESPUESTA: readonly RespuestaComprobacion[] = ["no", "si", "no_aplica"];

type ComprobacionVotada = { id: string; respuesta: RespuestaComprobacion; votos: Record<RespuestaComprobacion, number> };

/**
 * Vota cada comprobación por separado. Null si ninguna corrida trajo
 * comprobaciones para el requisito.
 */
function votarComprobaciones(porCorrida: readonly ResultadoSalida["comprobaciones"][]): ComprobacionVotada[] | null {
  const ids = [...new Set(porCorrida.flatMap((lista) => lista.map((c) => c.id)))];
  if (ids.length === 0) return null;
  return ids.map((id) => {
    const votos: Record<RespuestaComprobacion, number> = { si: 0, no: 0, no_aplica: 0 };
    for (const lista of porCorrida) {
      const r = lista.find((c) => c.id === id);
      if (r) votos[r.respuesta]++;
    }
    const respuesta = RIGOR_RESPUESTA.reduce((mejor, r) => (votos[r] > votos[mejor] ? r : mejor), RIGOR_RESPUESTA[0]);
    return { id, respuesta, votos };
  });
}

const PESO_SEVERIDAD: Record<SeveridadRiesgo, number> = { alta: 0, media: 1, baja: 2 };

export type ComprobacionConsolidada = ResultadoSalida["comprobaciones"][number] & {
  /** Cuántas corridas dieron cada respuesta. */
  votos: Record<RespuestaComprobacion, number>;
};

export type ResultadoConsolidado = Omit<ResultadoSalida, "comprobaciones"> & {
  /**
   * Veredicto de cada corrida. Null en un requisito con comprobaciones: ahí
   * se vota cada pregunta, y el consenso está en los votos de cada una.
   */
  votos: VotosVeredicto | null;
  discrepancias: DiscrepanciaVeredicto[];
  /** Cada comprobación con la respuesta de la mayoría y los votos de todas las corridas. */
  comprobaciones: ComprobacionConsolidada[];
};

export type SalidaConsolidada = {
  resumen: string;
  riesgos: RiesgoEvaluacion[];
  resultados: ResultadoConsolidado[];
  cartaSolicitud: string | null;
  corridas: number;
};

const votosVacios = (): VotosVeredicto => ({ cumple: 0, parcial: 0, no_cumple: 0, no_aplica: 0 });

/** Mayoría estricta: 2 de 3, 3 de 5. */
const mayoria = (n: number) => Math.floor(n / 2) + 1;

/** El primer resultado de cada código en una corrida (el modelo podría repetir uno). */
function porCodigo(salida: SalidaEvaluador): Map<string, ResultadoSalida> {
  const mapa = new Map<string, ResultadoSalida>();
  for (const r of salida.resultados) if (!mapa.has(r.codigo)) mapa.set(r.codigo, r);
  return mapa;
}

/** El veredicto con más votos. En un empate, el más exigente. */
export function veredictoMayoritario(votos: VotosVeredicto): Veredicto {
  return RIGOR.reduce((mejor, v) => (votos[v] > votos[mejor] ? v : mejor), RIGOR[0]);
}

/**
 * Une varias corridas del agente sobre el mismo expediente:
 * - Cada requisito queda con el veredicto de la mayoría y la justificación
 *   de una corrida que lo dio. Los demás veredictos quedan como discrepancias.
 *   Un requisito que una corrida no evaluó cuenta como discrepancia.
 * - El resumen y la carta salen de la corrida que más coincide con el
 *   resultado consolidado.
 * - Un riesgo se conserva si la mayoría de corridas señaló un riesgo sobre
 *   el mismo requisito (o un riesgo general, si no tiene requisito).
 * - En un requisito con comprobaciones se vota cada pregunta y el veredicto
 *   sale de las respuestas ganadoras, no de la mayoría de veredictos: con
 *   diez preguntas, tres corridas pueden fallar cada una en una distinta y
 *   quedar "parcial" las tres aunque todas las preguntas tengan mayoría de sí.
 *   `preguntas` (id → texto, ver `preguntasPorId`) arma la acción requerida
 *   con las preguntas que quedaron en "no".
 */
export function consolidarCorridas(
  salidas: readonly SalidaEvaluador[],
  preguntas: Readonly<Record<string, string>> = {},
): SalidaConsolidada {
  if (salidas.length === 0) throw new Error("No hay corridas que consolidar");
  const n = salidas.length;
  const mapas = salidas.map(porCodigo);

  // Códigos en el orden de la primera corrida; luego los que solo trajeron otras.
  const codigos = [...new Set(mapas.flatMap((m) => [...m.keys()]))];

  const elegidos = new Map<string, Veredicto>();
  const conteos = new Map<string, VotosVeredicto>();
  const votadas = new Map<string, ComprobacionVotada[]>();
  for (const codigo of codigos) {
    const votos = votosVacios();
    for (const m of mapas) {
      const r = m.get(codigo);
      if (r) votos[r.veredicto]++;
    }
    conteos.set(codigo, votos);
    const lista = votarComprobaciones(mapas.map((m) => m.get(codigo)?.comprobaciones ?? []));
    if (lista) votadas.set(codigo, lista);
    elegidos.set(codigo, lista ? veredictoPorComprobaciones(lista) : veredictoMayoritario(votos));
  }

  // La corrida representativa: la que más veredictos comparte con el consolidado.
  const coincidencias = mapas.map((m) => codigos.filter((c) => m.get(c)?.veredicto === elegidos.get(c)).length);
  const representativa = coincidencias.indexOf(Math.max(...coincidencias));
  // Se prueba primero la representativa y luego las demás en orden.
  const orden = [representativa, ...mapas.keys()].filter((i, pos, arr) => arr.indexOf(i) === pos);

  const resultados = codigos.map((codigo): ResultadoConsolidado => {
    const lista = votadas.get(codigo);
    if (lista) return consolidarConComprobaciones(codigo, lista, elegidos.get(codigo)!, orden.map((i) => mapas[i].get(codigo)), n, preguntas);

    const votos = conteos.get(codigo)!;
    const veredicto = elegidos.get(codigo)!;
    const base = orden.map((i) => mapas[i].get(codigo)).find((r) => r?.veredicto === veredicto)!;

    const discrepancias: DiscrepanciaVeredicto[] = RIGOR.filter((v) => v !== veredicto && votos[v] > 0).map((v) => ({
      veredicto: v,
      justificacion: orden.map((i) => mapas[i].get(codigo)).find((r) => r?.veredicto === v)!.justificacion,
      corridas: votos[v],
    }));
    const faltantes = n - Object.values(votos).reduce((a, b) => a + b, 0);
    if (faltantes > 0) {
      discrepancias.push({
        veredicto,
        justificacion: `${faltantes === 1 ? "Una corrida no evaluó" : `${faltantes} corridas no evaluaron`} este requisito.`,
        corridas: 0,
      });
    }

    return { ...base, votos, discrepancias, comprobaciones: [] };
  });

  return {
    resumen: salidas[representativa].resumen,
    cartaSolicitud: salidas[representativa].cartaSolicitud,
    riesgos: consolidarRiesgos(salidas, orden, elegidos, new Set(votadas.keys())),
    resultados,
    corridas: n,
  };
}

/**
 * Un requisito con comprobaciones: las respuestas votadas, con la evidencia de
 * una corrida que dio esa respuesta. La base es la corrida que más coincide
 * con las respuestas votadas, entre las que dieron el mismo veredicto si hay
 * alguna. Su justificación solo se usa si respondió todo igual que la
 * votación: si no, describe otras respuestas y se arma con las votadas. La
 * acción requerida se arma siempre con las preguntas votadas en "no", como en
 * cada corrida (`aplicarComprobaciones`).
 */
function consolidarConComprobaciones(
  codigo: string,
  lista: readonly ComprobacionVotada[],
  veredicto: Veredicto,
  enOrden: readonly (ResultadoSalida | undefined)[],
  n: number,
  preguntas: Readonly<Record<string, string>>,
): ResultadoConsolidado {
  const corridas = enOrden.filter((r): r is ResultadoSalida => r !== undefined);
  const coincidencias = (r: ResultadoSalida) =>
    lista.filter((c) => r.comprobaciones.find((x) => x.id === c.id)?.respuesta === c.respuesta).length;
  const mejor = (candidatas: ResultadoSalida[]) =>
    candidatas.reduce<ResultadoSalida | undefined>((m, r) => (!m || coincidencias(r) > coincidencias(m) ? r : m), undefined);
  const base = mejor(corridas.filter((r) => r.veredicto === veredicto)) ?? mejor(corridas)!;

  const comprobaciones = lista.map((c): ComprobacionConsolidada => {
    const fuente = [base, ...corridas].map((r) => r.comprobaciones.find((x) => x.id === c.id)).find((x) => x?.respuesta === c.respuesta)!;
    return { id: c.id, respuesta: c.respuesta, evidencia: fuente.evidencia, votos: c.votos };
  });

  const justificacion = coincidencias(base) === lista.length ? base.justificacion : justificacionPorComprobaciones(comprobaciones);
  // Sin el texto de una pregunta (no debería pasar) queda su id.
  const accionRequerida = accionPorComprobaciones(
    lista.filter((c) => c.respuesta === "no").map((c) => ({ pregunta: preguntas[c.id] ?? c.id })),
  );

  const faltantes = n - corridas.length;
  const discrepancias: DiscrepanciaVeredicto[] =
    faltantes > 0
      ? [
          {
            veredicto,
            justificacion: `${faltantes === 1 ? "Una corrida no evaluó" : `${faltantes} corridas no evaluaron`} este requisito.`,
            corridas: 0,
          },
        ]
      : [];

  return { ...base, codigo, veredicto, justificacion, accionRequerida, votos: null, discrepancias, comprobaciones };
}

/** Clave de agrupación de un riesgo: su requisito, o "general". */
const claveRiesgo = (codigo: string | null) => codigo ?? "";

function consolidarRiesgos(
  salidas: readonly SalidaEvaluador[],
  orden: readonly number[],
  elegidos: ReadonlyMap<string, Veredicto>,
  conComprobaciones: ReadonlySet<string>,
): RiesgoEvaluacion[] {
  const n = salidas.length;
  const corridasPorClave = new Map<string, number>();
  for (const s of salidas) {
    for (const clave of new Set(s.riesgos.map((r) => claveRiesgo(r.codigo)))) {
      corridasPorClave.set(clave, (corridasPorClave.get(clave) ?? 0) + 1);
    }
  }

  const riesgos: RiesgoEvaluacion[] = [];
  for (const [clave, corridas] of corridasPorClave) {
    if (corridas < mayoria(n)) continue;
    // Un requisito que no aplica no tiene riesgos que mostrar.
    if (clave && elegidos.get(clave) === "no_aplica") continue;
    // Uno con comprobaciones que cumple tampoco: la lista es cerrada y un
    // riesgo ahí es una exigencia que no está en ella.
    if (clave && conComprobaciones.has(clave) && elegidos.get(clave) === "cumple") continue;
    // El texto sale de la primera corrida (en el orden de representatividad) que lo señaló.
    const fuente = orden.map((i) => salidas[i]).find((s) => s.riesgos.some((r) => claveRiesgo(r.codigo) === clave))!;
    for (const r of fuente.riesgos) {
      if (claveRiesgo(r.codigo) === clave) riesgos.push({ ...r, corridas });
    }
  }

  const posicion = new Map([...elegidos.keys()].map((c, i) => [c, i]));
  return riesgos.sort(
    (a, b) =>
      PESO_SEVERIDAD[a.severidad ?? "baja"] - PESO_SEVERIDAD[b.severidad ?? "baja"] ||
      (posicion.get(a.codigo ?? "") ?? Infinity) - (posicion.get(b.codigo ?? "") ?? Infinity),
  );
}
