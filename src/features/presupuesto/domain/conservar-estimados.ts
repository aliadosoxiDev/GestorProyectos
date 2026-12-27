import type { FuenteCifra, Presupuesto } from "@/db/schema";
import { aplicarEdicion, cifraDe, type EdicionEstimable } from "./edicion";

/** Una cifra estimada del presupuesto: dónde está, su valor y su fuente. */
export type CifraConFuente = { edicion: EdicionEstimable; fuente: FuenteCifra };

/** Las cifras con origen `estimado`, como ediciones que las vuelven a poner. */
export function estimadosDe(presupuesto: Presupuesto): CifraConFuente[] {
  const cifras: CifraConFuente[] = [];
  const estimada = (f: FuenteCifra | null): f is FuenteCifra => f?.origen === "estimado";
  for (const c of presupuesto.componentes) {
    for (const p of c.partidas) {
      if (estimada(p.fuentePrecio) && p.valorUnitario !== null) {
        cifras.push({ edicion: { campo: "partida_precio", partidaId: p.id, valor: p.valorUnitario }, fuente: p.fuentePrecio });
      }
      if (estimada(p.fuenteCantidad) && p.cantidad !== null) {
        cifras.push({ edicion: { campo: "partida_cantidad", partidaId: p.id, valor: p.cantidad }, fuente: p.fuenteCantidad });
      }
    }
  }
  const { aiu } = presupuesto;
  if (aiu && estimada(aiu.fuente)) {
    for (const parte of ["administracion", "imprevistos", "utilidad"] as const) {
      if (aiu[parte] !== null) cifras.push({ edicion: { campo: `aiu_${parte}`, valor: aiu[parte] }, fuente: aiu.fuente });
    }
  }
  for (const equipo of ["gerencia", "interventoria"] as const) {
    const e = presupuesto[equipo];
    if (!e) continue;
    for (const i of e.integrantes) {
      if (!estimada(i.fuente)) continue;
      if (i.valorMensual !== null) cifras.push({ edicion: { campo: "integrante_valor", equipo, integranteId: i.id, valor: i.valorMensual }, fuente: i.fuente });
      if (i.meses !== null) cifras.push({ edicion: { campo: "integrante_meses", equipo, integranteId: i.id, valor: i.meses }, fuente: i.fuente });
    }
    if (estimada(e.fuente)) {
      if (e.factorMultiplicador !== null) cifras.push({ edicion: { campo: "equipo_factor", equipo, valor: e.factorMultiplicador }, fuente: e.fuente });
      if (e.porcentajeAdministracion !== null) {
        cifras.push({ edicion: { campo: "equipo_administracion", equipo, valor: e.porcentajeAdministracion }, fuente: e.fuente });
      }
      if (e.porcentajeUtilidad !== null) cifras.push({ edicion: { campo: "equipo_utilidad", equipo, valor: e.porcentajeUtilidad }, fuente: e.fuente });
    }
  }
  const { polizas, encargoFiduciario: fiducia } = presupuesto;
  if (polizas && estimada(polizas.fuente) && polizas.valor !== null) cifras.push({ edicion: { campo: "polizas", valor: polizas.valor }, fuente: polizas.fuente });
  if (fiducia && estimada(fiducia.fuente)) {
    if (fiducia.valorMensual !== null) cifras.push({ edicion: { campo: "fiducia_valor", valor: fiducia.valorMensual }, fuente: fiducia.fuente });
    if (fiducia.meses !== null) cifras.push({ edicion: { campo: "fiducia_meses", valor: fiducia.meses }, fuente: fiducia.fuente });
  }
  return cifras;
}

/**
 * Al volver a armar, un estimado que el equipo pidió se queda donde la nueva
 * corrida dejó el vacío. Si la corrida trae la cifra del expediente o con una
 * fuente, esa manda y el estimado se va.
 */
export function conservarEstimados(anterior: Presupuesto | null, nuevo: Presupuesto): Presupuesto {
  if (!anterior) return nuevo;
  let resultado = nuevo;
  for (const { edicion, fuente } of estimadosDe(anterior)) {
    if (cifraDe(resultado, edicion)?.valor !== null) continue;
    resultado = aplicarEdicion(resultado, edicion, fuente) ?? resultado;
  }
  return resultado;
}
