import type { EquipoCosteado, PartidaPresupuesto, Presupuesto } from "@/db/schema";

/**
 * Las cuentas del presupuesto con las fórmulas de la plantilla de Aliados Oxi
 * (`15. Plantilla Presupuesto.xlsx`, hojas Presupuesto final, Gerencia e
 * Interventoría). El modelo propone las partidas y el código suma: el modelo
 * suma mal presupuestos largos. Una cifra que falta cuenta como 0 y la
 * reportan las alertas (`alertas.ts`).
 */

/** IVA general, como en las fórmulas de la plantilla. */
export const TARIFA_IVA = 0.19;

/** Gravamen a los movimientos financieros: 4 por mil del subtotal general (Anexos 13 y 23). */
export const TARIFA_GMF = 0.004;

/** Tope del rubro contingente sobre los costos directos (Anexos 13 y 23). */
export const TOPE_CONTINGENTE = 0.1;

const valor = (n: number | null | undefined) => n ?? 0;

export type PartidaCalculada = PartidaPresupuesto & { iva: number; total: number };

/** Le falta el precio o la cantidad: su total cuenta como 0 y no es cierto. */
export const partidaIncompleta = (p: PartidaPresupuesto) => p.valorUnitario === null || p.cantidad === null;

/** Gerencia o interventoría sin personas o sin las cifras para costearlas (Anexos 13 y 23). */
export const equipoIncompleto = (e: EquipoCosteado) =>
  e.integrantes.length === 0 || e.factorMultiplicador === null || e.integrantes.some((i) => i.valorMensual === null || i.meses === null);

/**
 * Le falta una cifra que cambia el total: el precio o la cantidad de un ítem,
 * el costeo de la gerencia o la interventoría, las pólizas o la fiducia.
 */
export function presupuestoIncompleto(presupuesto: Presupuesto): boolean {
  const { componentes, gerencia, interventoria, polizas, encargoFiduciario: fiducia } = presupuesto;
  return (
    componentes.some((c) => c.partidas.some(partidaIncompleta)) ||
    [gerencia, interventoria].some((e) => e !== null && equipoIncompleto(e)) ||
    (polizas !== null && polizas.valor === null) ||
    (fiducia !== null && (fiducia.valorMensual === null || fiducia.meses === null))
  );
}

/** IVA = valor unitario × 19 % y total = (valor unitario + IVA) × cantidad + flete. */
export function calcularPartida(partida: PartidaPresupuesto): PartidaCalculada {
  const unitario = valor(partida.valorUnitario);
  const iva = partida.aplicaIva ? unitario * TARIFA_IVA : 0;
  return { ...partida, iva, total: (unitario + iva) * valor(partida.cantidad) + partida.flete };
}

export type EquipoCalculado = {
  /** Costo de cada integrante, en el orden del equipo. */
  integrantes: number[];
  subtotalPersonal: number;
  totalPersonal: number;
  logisticos: number;
  administracion: number;
  utilidad: number;
  subtotal: number;
  iva: number;
  total: number;
};

/**
 * Hojas Gerencia e Interventoría. Personal = dedicación × valor mensual ×
 * meses, y el total del personal es la suma por el factor multiplicador.
 * Gerencia: la administración (que ya incluye la utilidad) va sobre personal
 * más logísticos. Interventoría: administración y utilidad van sobre el
 * personal. Las dos llevan IVA sobre el subtotal.
 */
export function calcularEquipo(equipo: EquipoCosteado, tipo: "gerencia" | "interventoria"): EquipoCalculado {
  const integrantes = equipo.integrantes.map((i) => i.dedicacion * valor(i.valorMensual) * valor(i.meses));
  const subtotalPersonal = suma(integrantes);
  const totalPersonal = subtotalPersonal * valor(equipo.factorMultiplicador);
  const logisticos = valor(equipo.logisticos.valorUnitario) * valor(equipo.logisticos.cantidad);
  const baseAdministracion = tipo === "gerencia" ? totalPersonal + logisticos : totalPersonal;
  const administracion = baseAdministracion * valor(equipo.porcentajeAdministracion);
  const utilidad = tipo === "interventoria" ? totalPersonal * valor(equipo.porcentajeUtilidad) : 0;
  const subtotal = totalPersonal + logisticos + administracion + utilidad;
  const iva = subtotal * TARIFA_IVA;
  return { integrantes, subtotalPersonal, totalPersonal, logisticos, administracion, utilidad, subtotal, iva, total: subtotal + iva };
}

export type PresupuestoCalculado = {
  componentes: { id: string; nombre: string; partidas: PartidaCalculada[]; subtotal: number }[];
  /** Suma de los componentes: la base del rubro contingente. */
  costosDirectos: number;
  gerencia: EquipoCalculado | null;
  interventoria: EquipoCalculado | null;
  polizas: { base: number; iva: number; total: number };
  encargoFiduciario: number;
  contingente: number;
  subtotalTransversales: number;
  subtotalGeneral: number;
  gmf: number;
  total: number;
};

/** Todo el presupuesto, de las partidas al total con gastos financieros. */
export function calcularPresupuesto(presupuesto: Presupuesto): PresupuestoCalculado {
  const componentes = presupuesto.componentes.map((c) => {
    const partidas = c.partidas.map(calcularPartida);
    return { id: c.id, nombre: c.nombre, partidas, subtotal: suma(partidas.map((p) => p.total)) };
  });
  const costosDirectos = suma(componentes.map((c) => c.subtotal));

  const gerencia = presupuesto.gerencia ? calcularEquipo(presupuesto.gerencia, "gerencia") : null;
  const interventoria = presupuesto.interventoria ? calcularEquipo(presupuesto.interventoria, "interventoria") : null;
  const basePolizas = valor(presupuesto.polizas?.valor);
  const polizas = { base: basePolizas, iva: basePolizas * TARIFA_IVA, total: basePolizas * (1 + TARIFA_IVA) };
  const fiducia = presupuesto.encargoFiduciario;
  const encargoFiduciario = valor(fiducia?.valorMensual) * valor(fiducia?.meses);
  const contingente = costosDirectos * presupuesto.porcentajeContingente;

  const subtotalTransversales = valor(gerencia?.total) + polizas.total + encargoFiduciario + valor(interventoria?.total) + contingente;
  const subtotalGeneral = costosDirectos + subtotalTransversales;
  const gmf = subtotalGeneral * TARIFA_GMF;

  return {
    componentes,
    costosDirectos,
    gerencia,
    interventoria,
    polizas,
    encargoFiduciario,
    contingente,
    subtotalTransversales,
    subtotalGeneral,
    gmf,
    total: subtotalGeneral + gmf,
  };
}

function suma(valores: number[]) {
  return valores.reduce((a, b) => a + b, 0);
}
