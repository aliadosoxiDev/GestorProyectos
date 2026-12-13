import type { ActividadCronograma, Cronograma, EquipoCosteado, PartidaPresupuesto, Presupuesto } from "@/db/schema";

/** Un ítem con precio y cantidad del expediente. */
export const partida = (datos: Partial<PartidaPresupuesto> = {}): PartidaPresupuesto => ({
  id: "p1",
  concepto: "Portátil",
  unidad: "Unidad",
  valorUnitario: 2_000_000,
  aplicaIva: true,
  flete: 0,
  cantidad: 40,
  cantidadEstimada: false,
  fuentePrecio: { origen: "expediente", referencia: "Cotización.pdf, fila 3", fecha: null },
  fuenteCantidad: { origen: "expediente", referencia: "Estudio de necesidades.pdf, pág. 4", fecha: null },
  ...datos,
});

export const equipo = (meses = 10): EquipoCosteado => ({
  integrantes: [{ id: "e1", rol: "Director", perfil: "Ingeniero civil", dedicacion: 0.5, valorMensual: 8_000_000, meses, fuente: null }],
  factorMultiplicador: 2,
  logisticos: { concepto: "Viajes", valorUnitario: 500_000, cantidad: 4 },
  porcentajeAdministracion: 0.1,
  porcentajeUtilidad: 0.05,
  fuente: null,
});

export const actividad = (datos: Partial<ActividadCronograma>): ActividadCronograma => ({
  id: "a1",
  etapa: "ejecucion",
  nombre: "Entrega de portátiles",
  responsable: "Proveedor",
  inicio: 12,
  semanas: 8,
  componenteId: "c1",
  fuente: null,
  ...datos,
});

/** Proyecto en Fiducia con dos componentes, completo y coherente con su cronograma. */
export const presupuestoCompleto: Presupuesto = {
  componentes: [
    { id: "c1", nombre: "Dotación TIC", partidas: [partida()] },
    {
      id: "c2",
      nombre: "Formación docente",
      partidas: [partida({ id: "p2", concepto: "Taller", aplicaIva: false, valorUnitario: 3_000_000, cantidad: 5 })],
    },
  ],
  gerencia: equipo(),
  interventoria: equipo(),
  polizas: { valor: 1_000_000, fuente: null },
  encargoFiduciario: { valorMensual: 1_000_000, meses: 10, fuente: null },
  porcentajeContingente: 0.05,
  fuenteContingente: null,
};

export const cronogramaCompleto: Cronograma = {
  actividades: [
    actividad({ id: "a0", etapa: "preparacion", nombre: "Contrato de fiducia", responsable: "Contribuyente", inicio: 0, semanas: 3, componenteId: null }),
    actividad({ id: "a2", etapa: "gerencia", nombre: "Gerencia", responsable: "Gerente", inicio: 0, semanas: 40, componenteId: null }),
    actividad({ id: "a3", etapa: "interventoria", nombre: "Interventoría", responsable: "Interventor", inicio: 0, semanas: 40, componenteId: null }),
    actividad({ id: "a5", nombre: "Talleres", responsable: "Operador", inicio: 24, semanas: 6, componenteId: "c2" }),
    actividad({}),
    actividad({ id: "a6", etapa: "cierre", nombre: "Liquidación", responsable: "Gerente", inicio: 36, semanas: 4, componenteId: null }),
  ],
};
