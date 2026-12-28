import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { Presupuesto } from "@/db/schema/presupuestos";
import { citaVigente, type DocumentoMga } from "@/features/mga/domain/evidencia";
import { EVENTO_OXI_R } from "@/features/mga/domain/evento-oxi-r";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";

export function sitiosDeComponente(modelo: ModeloMga, componenteId: string) {
  return new Set(modelo.preparacion.productos.filter(p => p.componenteId === componenteId).flatMap(p => p.sitioIds));
}

/** El IVA, el flete y el AIU de la obra siguen la proporción de unidades. No se imputan gastos transversales. */
export function coberturaOxiR(modelo: ModeloMga, presupuesto: Presupuesto | null, soportes: DocumentoMga[]) {
  const calculo = presupuesto && calcularPresupuesto(presupuesto);
  const intervenidos = new Set(modelo.preparacion.productos.flatMap(p => p.sitioIds));
  const acreditados = new Set(modelo.sitios.filter(({ afectacion: a }) =>
    a && a.evento === EVENTO_OXI_R && a.evidencias.length && a.evidencias.every(c => citaVigente(c, soportes))).map(s => s.id));
  const sinAcreditar = modelo.sitios.filter(s => intervenidos.has(s.id) && !acreditados.has(s.id)).map(s => s.nombre);
  const partidas = (calculo?.componentes ?? []).flatMap(c => {
    const permitidos = sitiosDeComponente(modelo, c.id);
    return c.partidas.map(p => {
      const total = p.total + p.aiu;
      const filas = p.distribucion ?? [];
      const cantidad = p.cantidad ?? 0;
      const repartido = filas.reduce((n,f) => n + f.cantidad, 0);
      const tolerancia = Number.EPSILON * Math.max(cantidad, repartido) * (filas.length + 1);
      const valida = cantidad > 0 && filas.length > 0 && new Set(filas.map(f => f.sitioId)).size === filas.length &&
        filas.every(f => f.cantidad > 0 && permitidos.has(f.sitioId) && modelo.sitios.some(s => s.id === f.sitioId)) &&
        repartido <= cantidad + tolerancia;
      const completa = valida && Math.abs(repartido - cantidad) <= tolerancia;
      const unidades = filas.reduce((n,f) => n + (acreditados.has(f.sitioId) ? f.cantidad : 0), 0);
      const acreditado = valida ? total * Math.min(1, unidades / cantidad) : 0;
      return { ...p, total, componenteId: c.id, completa, acreditado, repartido, valida };
    });
  });
  const acreditado = partidas.reduce((n,p) => n + p.acreditado, 0);
  const directos = calculo?.costosDirectos ?? 0;
  return { partidas, sinAcreditar, acreditados, acreditado, directos, otros: (calculo?.total ?? 0) - directos };
}
