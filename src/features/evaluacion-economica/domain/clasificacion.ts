import type { Presupuesto } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { CatalogosRpc } from "@/db/schema/parametros-evaluacion";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";

type Hoja = "insumos" | "ingresosYBeneficios" | "depreciacion";
export type ConceptoRpc = {
  clave: string;
  nombre: string;
  hoja: Hoja;
  mercado: number;
  fila: number | null;
  fijo: boolean;
  /** El ítem está repartido entre varios insumos. `proporcion` suma 1. */
  partes?: ParteInsumo[];
};
export type ParteInsumo = { fila: number; proporcion: number };

export const INSUMO_FLETES = "Transporte";
export const INSUMO_IMPUESTOS = "Impuestos, pagos de derechos, contribuciones, multas y sanciones";
export const INSUMO_IMPREVISTOS = "Gastos imprevistos";

/** Pesos que puede faltarle o sobrarle a un desglose frente al valor unitario, por redondeo. */
const TOLERANCIA_DESGLOSE = 1;

export const sumaDesglose = (partes: readonly { valor: number }[]) => partes.reduce((a, p) => a + p.valor, 0);
export const desgloseCuadra = (partes: readonly { valor: number }[], valorUnitario: number | null) =>
  valorUnitario !== null && Math.abs(sumaDesglose(partes) - valorUnitario) <= TOLERANCIA_DESGLOSE;

/** En qué insumos va un ítem: los de su desglose, si todavía suma el valor unitario, o el que tiene clasificado. Null si no se sabe. */
export function partesDeInsumo(modelo: ModeloMga, catalogos: CatalogosRpc, partida: { id: string; valorUnitario: number | null }): ParteInsumo[] | null {
  const { desgloses = [], clasificaciones = [] } = modelo.evaluacion;
  const existe = (fila: number) => catalogos.insumos.registros.some((r) => r.fila === fila);
  const desglose = desgloses.find((d) => d.partidaId === partida.id);
  if (desglose) {
    if (!desgloseCuadra(desglose.partes, partida.valorUnitario) || !desglose.partes.every((p) => existe(p.fila))) return null;
    const suma = sumaDesglose(desglose.partes);
    return desglose.partes.map((p) => ({ fila: p.fila, proporcion: p.valor / suma }));
  }
  const fila = clasificaciones.find((c) => c.clave === "partida:" + partida.id)?.fila;
  return fila !== undefined && existe(fila) ? [{ fila, proporcion: 1 }] : null;
}

/** La clasificación sigue al id de la partida aunque cambie de posición. */
export function conceptosRpc(modelo: ModeloMga, presupuesto: Presupuesto | null, catalogos: CatalogosRpc) {
  const conceptos: ConceptoRpc[] = [];
  const filas = new Map(modelo.evaluacion.clasificaciones?.map((c) => [c.clave, c.fila]));
  function agregar(clave: string, nombre: string, mercado: number, hoja: Hoja = "insumos", automatico?: string) {
    const registros = catalogos[hoja].registros;
    const entrada = automatico ? registros.find((r) => r.nombre === automatico) : registros.find((r) => r.fila === filas.get(clave));
    conceptos.push({ clave, nombre, mercado, hoja, fila: entrada?.fila ?? null, fijo: !!automatico && !!entrada });
  }
  if (presupuesto) {
    const p = calcularPresupuesto(presupuesto);
    let impuestos = p.gmf + p.polizas.iva + (p.gerencia?.iva ?? 0) + (p.interventoria?.iva ?? 0) + (p.aiu?.iva ?? 0);
    let fletes = 0;
    for (const c of p.componentes) {
      for (const item of c.partidas) {
        const base = (item.valorUnitario ?? 0) * (item.cantidad ?? 0);
        impuestos += item.iva * (item.cantidad ?? 0);
        fletes += item.flete;
        if (!base) continue;
        const nombre = c.nombre + ", " + item.concepto;
        agregar("partida:" + item.id, nombre, base);
        const partes = partesDeInsumo(modelo, catalogos, item);
        if (partes && partes.length > 1) conceptos.at(-1)!.partes = partes;
        else if (partes) conceptos.at(-1)!.fila = partes[0].fila;
        agregar("activo:" + item.id, "Activo de " + nombre, base, "depreciacion");
      }
    }
    if (fletes) agregar("fletes", "Fletes", fletes, "insumos", INSUMO_FLETES);
    if (impuestos) agregar("impuestos", "IVA y GMF", impuestos, "insumos", INSUMO_IMPUESTOS);
    if (p.aiu?.administracion) agregar("aiu_administracion", "Administración de la obra (AIU)", p.aiu.administracion);
    if (p.aiu?.utilidad) agregar("aiu_utilidad", "Utilidad de la obra (AIU)", p.aiu.utilidad);
    if (p.aiu?.imprevistos) agregar("aiu_imprevistos", "Imprevistos de la obra (AIU)", p.aiu.imprevistos, "insumos", INSUMO_IMPREVISTOS);
    if (p.contingente) agregar("contingente", "Contingente", p.contingente, "insumos", INSUMO_IMPREVISTOS);
    if (p.gerencia?.subtotal) agregar("gerencia", "Gerencia", p.gerencia.subtotal);
    if (p.interventoria?.subtotal) agregar("interventoria", "Interventoría", p.interventoria.subtotal);
    if (p.polizas.base) agregar("polizas", "Pólizas", p.polizas.base);
    if (p.encargoFiduciario) agregar("fiducia", "Encargo fiduciario", p.encargoFiduciario);
  }
  const costo = modelo.preparacion.operacion?.costoAnual.valor;
  if (costo) agregar("operacion", "Operación anual", costo);
  if (modelo.evaluacion.metodo === "costo_beneficio") {
    const { anioInicio, horizonteAnios } = modelo.evaluacion;
    for (const b of modelo.preparacion.beneficios) {
      if (anioInicio !== null && horizonteAnios !== null && !b.serie.some((s) => s.anio >= anioInicio && s.anio <= anioInicio + horizonteAnios)) continue;
      agregar("beneficio:" + b.id, b.descripcion, 0, "ingresosYBeneficios");
    }
  }
  return conceptos;
}

/** El activo se pone en servicio al terminar la inversión. Solo se recupera el saldo al cierre. */
export function convertirConceptos(conceptos: ConceptoRpc[], catalogos: CatalogosRpc, aniosUso: number) {
  let inversion = 0;
  let operacion = 0;
  let salvamento = 0;
  const beneficios = new Map<string, number>();
  const faltan: string[] = [];
  for (const c of conceptos) {
    if (c.hoja === "depreciacion") {
      const activo = catalogos.depreciacion.registros.find((r) => r.fila === c.fila);
      if (activo) salvamento += c.mercado * activo.rpc * Math.max(0, 1 - aniosUso / activo.vidaUtilAnios);
      continue;
    }
    if (c.partes) {
      for (const parte of c.partes) inversion += c.mercado * parte.proporcion * catalogos.insumos.registros.find((r) => r.fila === parte.fila)!.rpc;
      continue;
    }
    const entrada = catalogos[c.hoja].registros.find((r) => r.fila === c.fila);
    if (!entrada) faltan.push("la clasificación RPC de " + c.nombre);
    else if (c.hoja === "ingresosYBeneficios") beneficios.set(c.clave, entrada.rpc);
    else if (c.clave === "operacion") operacion = c.mercado * entrada.rpc;
    else inversion += c.mercado * entrada.rpc;
  }
  return { inversion, operacion, salvamento, beneficios, faltan };
}
