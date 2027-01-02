import type { Cronograma, Presupuesto } from "@/db/schema";
import type { ModeloMga, ProductoMga } from "@/db/schema/modelos-mga";
import type { CatalogosRpc } from "@/db/schema/parametros-evaluacion";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import catalogos from "../../contenido/catalogos-rpc-mga.json";
import { modeloCoherente } from "./modelo-mga";
import { actividad, partida, presupuestoCompleto } from "./presupuesto";

/** El catálogo del DNP que usa la app, con las filas y los nombres verdaderos. */
export const CATALOGOS_INSUMOS = catalogos as unknown as CatalogosRpc;

export const centavosDelPresupuesto = (presupuesto: Presupuesto) => Math.round(calcularPresupuesto(presupuesto).total * 100);

const CITA = { documentoId: "d", versionId: "v", documento: "APU.pdf", pagina: 1, fragmento: "Cubierta 180.000,35" };

/**
 * Un proyecto inventado con dotación y obra, que dura 15 meses: dos productos
 * con dos actividades cada uno, IVA, flete, AIU, un ítem desglosado y centavos.
 */
export function proyectoCosteable(): { modelo: ModeloMga; presupuesto: Presupuesto; cronograma: Cronograma } {
  const presupuesto: Presupuesto = {
    ...presupuestoCompleto,
    aiu: { administracion: 0.18, imprevistos: 0.03, utilidad: 0.05, fuente: null },
    componentes: [
      {
        id: "c1",
        nombre: "Dotación",
        partidas: [partida({ id: "silla", concepto: "Silla", valorUnitario: 83_333.33, cantidad: 7, flete: 125_000.5 }), partida({ id: "taller", concepto: "Taller", aplicaIva: false, valorUnitario: 1_500_000, cantidad: 3 })],
      },
      {
        id: "c2",
        nombre: "Mejoramiento",
        partidas: [
          partida({ id: "cubierta", concepto: "Cubierta", unidad: "m2", aplicaIva: false, llevaAiu: true, valorUnitario: 180_000.35, cantidad: 41.7 }),
          partida({ id: "pintura", concepto: "Pintura", unidad: "m2", aplicaIva: false, llevaAiu: true, valorUnitario: 21_999.99, cantidad: 133.3 }),
        ],
      },
    ],
  };
  const modelo = modeloCoherente();
  const [base] = modelo.preparacion.productos;
  const producto = (id: string, componenteId: string, actividades: [string, string[]][]): ProductoMga => ({
    ...base,
    id,
    nombre: `Producto ${id}`,
    componenteId,
    indicadores: [],
    actividades: actividades.map(([nombre, partidaIds], i) => ({ id: `${id}-${i}`, nombre, etapa: "inversion", cronogramaId: null, partidaIds })),
  });
  modelo.preparacion.productos = [
    producto("dotacion", "c1", [["Comprar las sillas", ["silla"]], ["Dictar los talleres", ["taller"]]]),
    producto("obra", "c2", [["Cambiar la cubierta", ["cubierta"]], ["Pintar los muros", ["pintura"]]]),
  ];
  // Los del modelo de base son de un producto que aquí no está.
  modelo.preparacion.riesgos = [];
  modelo.programacion.metasPorVigencia = [];
  modelo.evaluacion = {
    ...modelo.evaluacion,
    parametros: "prueba",
    clasificaciones: [
      ["partida:silla", 5],
      ["partida:taller", 18],
      ["partida:pintura", 5],
      ["aiu_administracion", 17],
      ["aiu_utilidad", 17],
      ["gerencia", 17],
      ["interventoria", 17],
      ["polizas", 14],
      ["fiducia", 14],
    ].map(([clave, fila]) => ({ clave: String(clave), fila: Number(fila) })),
    desgloses: [{ partidaId: "cubierta", partes: [{ fila: 4, valor: 60_000.1 }, { fila: 5, valor: 110_000.25 }, { fila: 9, valor: 10_000 }], respaldo: { tipo: "con_fuente", cita: CITA } }],
  };
  return { modelo, presupuesto, cronograma: { actividades: [actividad({ inicio: 0, semanas: 60 })] } };
}
