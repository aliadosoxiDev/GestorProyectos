import type { FuenteCifra, Presupuesto } from "@/db/schema";
import type { EdicionEstimable } from "./edicion";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Dónde está una cifra, sin el valor. */
export type DestinoEstimable = DistributiveOmit<EdicionEstimable, "valor">;

/** Una cifra vacía del presupuesto: dónde está, cómo se llama y en qué se mide. */
export type VacioPresupuesto = {
  /** Estable entre lecturas: el campo y los ids, no la posición. */
  clave: string;
  destino: DestinoEstimable;
  etiqueta: string;
  /** "pesos", "fraccion" (0.08 es 8 %) o la unidad de la cantidad. */
  medida: string;
};

const NOMBRE_EQUIPO = { gerencia: "gerencia", interventoria: "interventoría" } as const;

/** Una cifra del presupuesto que Hugo puede llenar o corregir, con lo que tiene hoy. */
export type CifraPresupuesto = VacioPresupuesto & { valor: number | null; fuente: FuenteCifra | null };

/**
 * Las cifras que se pueden estimar o corregir una por una: precios y
 * cantidades de los ítems, el costeo de gerencia e interventoría, pólizas y
 * fiducia, con su valor y su fuente de hoy. El rubro contingente no: es una
 * decisión de la estructura de costos y se cambia en la tabla.
 */
export function cifrasDe(presupuesto: Presupuesto): CifraPresupuesto[] {
  const cifras: CifraPresupuesto[] = [];
  for (const c of presupuesto.componentes) {
    for (const p of c.partidas) {
      cifras.push({
        clave: `precio:${p.id}`,
        destino: { campo: "partida_precio", partidaId: p.id },
        etiqueta: `precio de ${p.concepto}, en ${c.nombre}`,
        medida: `pesos por ${p.unidad}, sin IVA`,
        valor: p.valorUnitario,
        fuente: p.fuentePrecio,
      });
      cifras.push({
        clave: `cantidad:${p.id}`,
        destino: { campo: "partida_cantidad", partidaId: p.id },
        etiqueta: `cantidad de ${p.concepto}, en ${c.nombre}`,
        medida: p.unidad,
        valor: p.cantidad,
        fuente: p.fuenteCantidad,
      });
    }
  }
  if (presupuesto.aiu && presupuesto.componentes.some((c) => c.partidas.some((p) => p.llevaAiu))) {
    for (const [parte, nombre] of [["administracion", "administración"], ["imprevistos", "imprevistos"], ["utilidad", "utilidad"]] as const) {
      cifras.push({
        clave: `aiu:${parte}`,
        destino: { campo: `aiu_${parte}` },
        etiqueta: `porcentaje de ${nombre} del AIU de la obra`,
        medida: "fracción, 0.08 es 8 %",
        valor: presupuesto.aiu[parte],
        fuente: presupuesto.aiu.fuente,
      });
    }
  }
  for (const equipo of ["gerencia", "interventoria"] as const) {
    const e = presupuesto[equipo];
    if (!e) continue;
    const nombre = NOMBRE_EQUIPO[equipo];
    for (const i of e.integrantes) {
      cifras.push({
        clave: `valor:${equipo}:${i.id}`,
        destino: { campo: "integrante_valor", equipo, integranteId: i.id },
        etiqueta: `valor mensual de ${i.rol}${i.perfil ? ` (${i.perfil})` : ""}, en ${nombre}`,
        medida: "pesos al mes",
        valor: i.valorMensual,
        fuente: i.fuente,
      });
      cifras.push({
        clave: `meses:${equipo}:${i.id}`,
        destino: { campo: "integrante_meses", equipo, integranteId: i.id },
        etiqueta: `meses de ${i.rol}, en ${nombre}`,
        medida: "meses",
        valor: i.meses,
        fuente: i.fuente,
      });
    }
    cifras.push({
      clave: `factor:${equipo}`,
      destino: { campo: "equipo_factor", equipo },
      etiqueta: `factor multiplicador de ${nombre}`,
      medida: "número, como 2.1",
      valor: e.factorMultiplicador,
      fuente: e.fuente,
    });
    cifras.push({
      clave: `administracion:${equipo}`,
      destino: { campo: "equipo_administracion", equipo },
      etiqueta: `porcentaje de administración de ${nombre}`,
      medida: "fracción, 0.08 es 8 %",
      valor: e.porcentajeAdministracion,
      fuente: e.fuente,
    });
    if (equipo === "interventoria") {
      cifras.push({
        clave: `utilidad:${equipo}`,
        destino: { campo: "equipo_utilidad", equipo },
        etiqueta: `porcentaje de utilidad de ${nombre}`,
        medida: "fracción, 0.08 es 8 %",
        valor: e.porcentajeUtilidad,
        fuente: e.fuente,
      });
    }
  }
  if (presupuesto.polizas) {
    cifras.push({ clave: "polizas", destino: { campo: "polizas" }, etiqueta: "pólizas", medida: "pesos, sin IVA", valor: presupuesto.polizas.valor, fuente: presupuesto.polizas.fuente });
  }
  const fiducia = presupuesto.encargoFiduciario;
  if (fiducia) {
    cifras.push({
      clave: "fiducia:valor",
      destino: { campo: "fiducia_valor" },
      etiqueta: "valor mensual del encargo fiduciario",
      medida: "pesos al mes",
      valor: fiducia.valorMensual,
      fuente: fiducia.fuente,
    });
    cifras.push({ clave: "fiducia:meses", destino: { campo: "fiducia_meses" }, etiqueta: "meses del encargo fiduciario", medida: "meses", valor: fiducia.meses, fuente: fiducia.fuente });
  }
  return cifras;
}

/**
 * Las cifras que faltan y que se pueden estimar: precios y cantidades de los
 * ítems, el costeo de gerencia e interventoría, pólizas y fiducia.
 */
export function vaciosDe(presupuesto: Presupuesto): VacioPresupuesto[] {
  return cifrasDe(presupuesto)
    .filter((c) => c.valor === null)
    .map(({ clave, destino, etiqueta, medida }) => ({ clave, destino, etiqueta, medida }));
}
