import type { Presupuesto } from "@/db/schema";
import type { EdicionEstimable } from "../edicion";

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

/**
 * Las cifras que faltan y que se pueden estimar: precios y cantidades de los
 * ítems, el costeo de gerencia e interventoría, pólizas y fiducia.
 */
export function vaciosDe(presupuesto: Presupuesto): VacioPresupuesto[] {
  const vacios: VacioPresupuesto[] = [];
  for (const c of presupuesto.componentes) {
    for (const p of c.partidas) {
      if (p.valorUnitario === null) {
        vacios.push({
          clave: `precio:${p.id}`,
          destino: { campo: "partida_precio", partidaId: p.id },
          etiqueta: `precio de ${p.concepto}, en ${c.nombre}`,
          medida: `pesos por ${p.unidad}, sin IVA`,
        });
      }
      if (p.cantidad === null) {
        vacios.push({
          clave: `cantidad:${p.id}`,
          destino: { campo: "partida_cantidad", partidaId: p.id },
          etiqueta: `cantidad de ${p.concepto}, en ${c.nombre}`,
          medida: p.unidad,
        });
      }
    }
  }
  for (const equipo of ["gerencia", "interventoria"] as const) {
    const e = presupuesto[equipo];
    if (!e) continue;
    const nombre = NOMBRE_EQUIPO[equipo];
    for (const i of e.integrantes) {
      if (i.valorMensual === null) {
        vacios.push({
          clave: `valor:${equipo}:${i.id}`,
          destino: { campo: "integrante_valor", equipo, integranteId: i.id },
          etiqueta: `valor mensual de ${i.rol}${i.perfil ? ` (${i.perfil})` : ""}, en ${nombre}`,
          medida: "pesos al mes",
        });
      }
      if (i.meses === null) {
        vacios.push({
          clave: `meses:${equipo}:${i.id}`,
          destino: { campo: "integrante_meses", equipo, integranteId: i.id },
          etiqueta: `meses de ${i.rol}, en ${nombre}`,
          medida: "meses",
        });
      }
    }
    if (e.factorMultiplicador === null) {
      vacios.push({ clave: `factor:${equipo}`, destino: { campo: "equipo_factor", equipo }, etiqueta: `factor multiplicador de ${nombre}`, medida: "número, como 2.1" });
    }
    if (e.porcentajeAdministracion === null) {
      vacios.push({
        clave: `administracion:${equipo}`,
        destino: { campo: "equipo_administracion", equipo },
        etiqueta: `porcentaje de administración de ${nombre}`,
        medida: "fracción, 0.08 es 8 %",
      });
    }
    if (equipo === "interventoria" && e.porcentajeUtilidad === null) {
      vacios.push({
        clave: `utilidad:${equipo}`,
        destino: { campo: "equipo_utilidad", equipo },
        etiqueta: `porcentaje de utilidad de ${nombre}`,
        medida: "fracción, 0.08 es 8 %",
      });
    }
  }
  if (presupuesto.polizas && presupuesto.polizas.valor === null) {
    vacios.push({ clave: "polizas", destino: { campo: "polizas" }, etiqueta: "pólizas", medida: "pesos, sin IVA" });
  }
  const fiducia = presupuesto.encargoFiduciario;
  if (fiducia?.valorMensual === null) {
    vacios.push({ clave: "fiducia:valor", destino: { campo: "fiducia_valor" }, etiqueta: "valor mensual del encargo fiduciario", medida: "pesos al mes" });
  }
  if (fiducia?.meses === null) {
    vacios.push({ clave: "fiducia:meses", destino: { campo: "fiducia_meses" }, etiqueta: "meses del encargo fiduciario", medida: "meses" });
  }
  return vacios;
}
