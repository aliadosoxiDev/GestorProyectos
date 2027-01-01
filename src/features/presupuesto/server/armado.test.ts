import { expect, it, vi } from "vitest";
import type { InsumosPresupuesto } from "../data/obtener-insumos-presupuesto";
import { presupuestoDePropuesta, type PropuestaPresupuesto } from "../domain/propuesta";
import { cronogramaDePropuesta } from "../domain/propuesta-cronograma";
import { prepararPropuesta, prepararCronograma, integrarEquipo, finalizarArmado } from "./armado";
import { guardarPresupuesto } from "../data/guardar-presupuesto";
vi.mock("../data/guardar-presupuesto", () => ({ guardarPresupuesto: vi.fn() }));
vi.mock("../data/obtener-presupuesto", () => ({ obtenerPresupuesto: async () => null }));
vi.mock("@/features/mga/data/obtener-modelo-mga", () => ({ obtenerModeloMga: async () => null }));
vi.mock("node:crypto", async (importOriginal) => ({ ...(await importOriginal<typeof import("node:crypto")>()), randomUUID: vi.fn().mockReturnValueOnce("uno").mockReturnValueOnce("dos") }));
const partida = (datos: Partial<PropuestaPresupuesto["componentes"][number]["partidas"][number]>) => ({
  id: null,
  concepto: "Portátil",
  unidad: "Unidad",
  cantidad: 10,
  cantidadEstimada: false,
  referenciaCantidad: "Estudio de necesidades.pdf, pág. 4",
  bienDelAlcance: null,
  tablaPorMunicipio: null,
  valorUnitario: 2_000_000,
  referenciaPrecio: "Cotización Tecnoandina.pdf, fila 3",
  iva: "aparte" as const,
  llevaAiu: false,
  cotizaciones: [],
  precioIncluyeEntrega: false,
  flete: 0,
  ...datos,
});

const propuesta = (datos: Partial<PropuestaPresupuesto> = {}): PropuestaPresupuesto => ({
  alcance: "Dotación de equipos de cómputo",
  porPresupuestar: [],
  componentes: [{ id: null, nombre: "Dotación tecnológica", partidas: [partida({})] }],
  aiu: null,
  gerencia: {
    integrantes: [{ id: null, rol: "Gerente", perfil: "Ingeniero", dedicacion: 0.5, valorMensual: null, meses: 6, referencia: null }],
    factorMultiplicador: null,
    logisticos: { concepto: "", valorUnitario: null, cantidad: null },
    porcentajeAdministracion: 8,
    porcentajeUtilidad: null,
    referencia: null,
  },
  interventoria: null,
  polizas: { valor: 5_000_000, referencia: null },
  encargoFiduciario: null,
  porcentajeContingente: 0.05,
  referenciaContingente: null,
  observaciones: [],
  ...datos,
});

it("con los mismos insumos guarda el presupuesto y cronograma de las conversiones originales", async () => {
  const insumos = { proyecto: { municipios: [] }, documentos: [], anterior: null, cronogramaAnterior: null } as unknown as InsumosPresupuesto;
  const entrada = propuesta({
    componentes: [{ id: null, nombre: "Equipos", partidas: [partida({ cantidad: null, valorUnitario: null })] }],
    gerencia: null,
    polizas: null,
  });
  const usage = { entrada: 0, salida: 0 };
  const preparado = await prepararPropuesta(insumos, null, { propuesta: entrada, modelo: "prueba", omitidos: [], usage }, async () => ({ pares: [], usage }));
  const opciones = { documentos: [], fecha: preparado.fecha, nuevoId: vi.fn().mockReturnValueOnce("uno").mockReturnValueOnce("dos"), anterior: null };
  const presupuesto = presupuestoDePropuesta(entrada, opciones);
  expect(preparado.presupuesto).toEqual(presupuesto);
  const plan = { actividades: [], observaciones: [] };
  const cronograma = prepararCronograma(insumos, preparado, plan);
  expect(cronograma).toEqual(cronogramaDePropuesta(plan, { ...opciones, presupuesto }));
  const integrado = await integrarEquipo("p", presupuesto, cronograma, preparado.lugar, null);
  await finalizarArmado("p", integrado, null, [], { modelo: "prueba", tokensEntrada: 0, tokensSalida: 0, documentosOmitidos: [] }, { soloSiArma: {} });
  expect(guardarPresupuesto).toHaveBeenCalledWith(expect.objectContaining({ presupuesto, cronograma, version: 0, soloSiArma: {} }));
});
