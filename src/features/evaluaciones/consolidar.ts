import type {
  DiscrepanciaVeredicto,
  RespuestaComprobacion,
  RiesgoEvaluacion,
  SeveridadRiesgo,
  Veredicto,
  VotosVeredicto,
} from "@/db/schema";
import type { ResultadoSalida, SalidaEvaluador } from "./schemas";

/**
 * Veces que el agente evalúa el mismo expediente. Un modelo no da siempre el
 * mismo veredicto ante la misma entrada (ni con temperatura 0): con tres
 * corridas, cada requisito queda con el de la mayoría y los que no coinciden
 * se marcan para revisión humana.
 */
export const CORRIDAS_POR_EVALUACION = 3;

/** De más a menos exigente: en un empate gana el que pide más revisión. */
const RIGOR: readonly Veredicto[] = ["no_cumple", "parcial", "cumple", "no_aplica"];

const PESO_SEVERIDAD: Record<SeveridadRiesgo, number> = { alta: 0, media: 1, baja: 2 };

export type ComprobacionConsolidada = ResultadoSalida["comprobaciones"][number] & {
  /** Cuántas corridas dieron cada respuesta. */
  votos: Record<RespuestaComprobacion, number>;
};

export type ResultadoConsolidado = Omit<ResultadoSalida, "comprobaciones"> & {
  votos: VotosVeredicto;
  discrepancias: DiscrepanciaVeredicto[];
  /**
   * Las respuestas de la corrida de la que sale la justificación (así
   * coinciden con el veredicto) y los votos de todas las corridas.
   */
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
 * - En un requisito con comprobaciones, la lista es la de la corrida elegida
 *   (su veredicto sale de ella) con los votos de cada respuesta.
 */
export function consolidarCorridas(salidas: readonly SalidaEvaluador[]): SalidaConsolidada {
  if (salidas.length === 0) throw new Error("No hay corridas que consolidar");
  const n = salidas.length;
  const mapas = salidas.map(porCodigo);

  // Códigos en el orden de la primera corrida; luego los que solo trajeron otras.
  const codigos = [...new Set(mapas.flatMap((m) => [...m.keys()]))];

  const elegidos = new Map<string, Veredicto>();
  const conteos = new Map<string, VotosVeredicto>();
  for (const codigo of codigos) {
    const votos = votosVacios();
    for (const m of mapas) {
      const r = m.get(codigo);
      if (r) votos[r.veredicto]++;
    }
    conteos.set(codigo, votos);
    elegidos.set(codigo, veredictoMayoritario(votos));
  }

  // La corrida representativa: la que más veredictos comparte con el consolidado.
  const coincidencias = mapas.map((m) => codigos.filter((c) => m.get(c)?.veredicto === elegidos.get(c)).length);
  const representativa = coincidencias.indexOf(Math.max(...coincidencias));
  // Se prueba primero la representativa y luego las demás en orden.
  const orden = [representativa, ...mapas.keys()].filter((i, pos, arr) => arr.indexOf(i) === pos);

  const resultados = codigos.map((codigo): ResultadoConsolidado => {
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

    const comprobaciones = base.comprobaciones.map((c): ComprobacionConsolidada => {
      const votosRespuesta: Record<RespuestaComprobacion, number> = { si: 0, no: 0, no_aplica: 0 };
      for (const m of mapas) {
        const r = m.get(codigo)?.comprobaciones.find((x) => x.id === c.id);
        if (r) votosRespuesta[r.respuesta]++;
      }
      return { ...c, votos: votosRespuesta };
    });

    return { ...base, votos, discrepancias, comprobaciones };
  });

  return {
    resumen: salidas[representativa].resumen,
    cartaSolicitud: salidas[representativa].cartaSolicitud,
    riesgos: consolidarRiesgos(salidas, orden, elegidos),
    resultados,
    corridas: n,
  };
}

/** Clave de agrupación de un riesgo: su requisito, o "general". */
const claveRiesgo = (codigo: string | null) => codigo ?? "";

function consolidarRiesgos(
  salidas: readonly SalidaEvaluador[],
  orden: readonly number[],
  elegidos: ReadonlyMap<string, Veredicto>,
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
