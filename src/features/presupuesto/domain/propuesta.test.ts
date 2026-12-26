import { describe, expect, it } from "vitest";
import type { Presupuesto } from "@/db/schema";
import {
  aplicarPrecios,
  observacionCargosPorCotizar,
  preciosPendientes,
  presupuestoDePropuesta,
  reutilizarPreciosCalculados,
  type PropuestaPresupuesto,
} from "./propuesta";
import { presupuestoSchema } from "../schemas";

const FECHA = "2026-12-12";
const DOCUMENTOS = ["Estudio de necesidades.pdf", "Cotización Tecnoandina.pdf"];

function generador() {
  let n = 0;
  return () => `nuevo-${++n}`;
}

const partida = (datos: Partial<PropuestaPresupuesto["componentes"][number]["partidas"][number]>) => ({
  id: null,
  concepto: "Portátil",
  unidad: "Unidad",
  cantidad: 10,
  cantidadEstimada: false,
  referenciaCantidad: "Estudio de necesidades.pdf, pág. 4",
  tablaPorMunicipio: null,
  valorUnitario: 2_000_000,
  referenciaPrecio: "Cotización Tecnoandina.pdf, fila 3",
  aplicaIva: true,
  flete: 0,
  ...datos,
});

const propuesta = (datos: Partial<PropuestaPresupuesto> = {}): PropuestaPresupuesto => ({
  alcance: "Dotación de equipos de cómputo",
  componentes: [{ id: null, nombre: "Dotación tecnológica", partidas: [partida({})] }],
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

describe("presupuestoDePropuesta", () => {
  it("marca el origen de cada cifra según de dónde dice el modelo que sale", () => {
    const p = presupuestoDePropuesta(
      propuesta({
        componentes: [
          {
            id: null,
            nombre: "Dotación tecnológica",
            partidas: [
              partida({}),
              partida({ concepto: "Tableta", cantidad: 30, cantidadEstimada: true, referenciaCantidad: "Ficha: 3 sedes", valorUnitario: 900_000, referenciaPrecio: null }),
            ],
          },
        ],
      }),
      { anterior: null, documentos: DOCUMENTOS, fecha: FECHA, nuevoId: generador() },
    );

    const [conSoporte, estimada] = p.componentes[0].partidas;
    expect(conSoporte).toMatchObject({
      valorUnitario: 2_000_000,
      cantidadEstimada: false,
      fuentePrecio: { origen: "expediente", referencia: "Cotización Tecnoandina.pdf, fila 3", fecha: null },
      fuenteCantidad: { origen: "expediente" },
    });
    // Un precio sin documento no se acepta en este paso: se busca después.
    expect(estimada).toMatchObject({ valorUnitario: null, fuentePrecio: null, cantidadEstimada: true, fuenteCantidad: { origen: "calculado", fecha: FECHA } });
    expect(p.gerencia?.porcentajeAdministracion).toBe(0.08);
    expect(p.polizas?.fuente).toEqual({ origen: "calculado", referencia: null, fecha: FECHA });
    expect(presupuestoSchema.safeParse(p).success).toBe(true);
  });

  it("una cita a la norma o a un documento que no está en el expediente no hace la cifra del expediente", () => {
    const p = presupuestoDePropuesta(
      propuesta({
        componentes: [
          {
            id: null,
            nombre: "Dotación",
            partidas: [partida({ referenciaPrecio: "Cotización de otro proveedor.pdf" }), partida({ referenciaPrecio: "cotización  TECNOANDINA, fila 3" })],
          },
        ],
        referenciaContingente: "Manual Operativo OXI-R, Tabla 3, pág. 22",
      }),
      { anterior: null, documentos: DOCUMENTOS, fecha: FECHA, nuevoId: generador() },
    );
    const [otra, propia] = p.componentes[0].partidas;
    expect(otra).toMatchObject({ valorUnitario: null, fuentePrecio: null });
    expect(propia.fuentePrecio?.origen).toBe("expediente");
    expect(p.fuenteContingente).toEqual({ origen: "calculado", referencia: "Manual Operativo OXI-R, Tabla 3, pág. 22", fecha: FECHA });

    const sinExpediente = presupuestoDePropuesta(propuesta(), { anterior: null, documentos: [], fecha: FECHA, nuevoId: generador() });
    expect(sinExpediente.componentes[0].partidas[0]).toMatchObject({ valorUnitario: null, cantidadEstimada: true });
  });

  it("reutiliza los ids del presupuesto anterior una sola vez y descarta los inventados", () => {
    const primero = presupuestoDePropuesta(propuesta(), { anterior: null, documentos: DOCUMENTOS, fecha: FECHA, nuevoId: generador() });
    const idComponente = primero.componentes[0].id;
    const idPartida = primero.componentes[0].partidas[0].id;

    const segundo = presupuestoDePropuesta(
      propuesta({
        componentes: [
          { id: idComponente, nombre: "Dotación tecnológica", partidas: [partida({ id: idPartida }), partida({ id: idPartida }), partida({ id: "inventado" })] },
        ],
      }),
      { anterior: primero, documentos: DOCUMENTOS, fecha: FECHA, nuevoId: () => `otro-${Math.random()}` },
    );
    const ids = segundo.componentes[0].partidas.map((x) => x.id);
    expect(segundo.componentes[0].id).toBe(idComponente);
    expect(ids[0]).toBe(idPartida);
    expect(new Set(ids).size).toBe(3);
    expect(ids).not.toContain("inventado");
  });
});

describe("precios", () => {
  const base = () => presupuestoDePropuesta(
    propuesta({ componentes: [{ id: null, nombre: "Dotación", partidas: [partida({ valorUnitario: null, referenciaPrecio: null })] }] }),
    { anterior: null, documentos: DOCUMENTOS, fecha: FECHA, nuevoId: generador() },
  );

  it("lista lo que falta por precio, ítems y personas", () => {
    expect(preciosPendientes(base())).toEqual([
      { id: "nuevo-2", tipo: "partida", nombre: "Portátil", detalle: "Unidad", grupo: "Dotación" },
      { id: "nuevo-3", tipo: "integrante", nombre: "Gerente", detalle: "Ingeniero", grupo: "Gerencia" },
    ]);
  });

  it("aplica solo precios de pendientes con URL consultada y quita el IVA incluido", () => {
    const consultada = "https://tienda.example/portatil";
    const { presupuesto, descartados } = aplicarPrecios(
      base(),
      [
        { id: "nuevo-2", valor: 2_380_000, incluyeIva: true, url: consultada, fecha: null },
        { id: "nuevo-3", valor: 8_000_000, incluyeIva: false, url: "https://inventada.example", fecha: "2026-11-01" },
        { id: "no-existe", valor: 1, incluyeIva: false, url: consultada, fecha: null },
      ],
      { fecha: FECHA, verificada: (url) => url === consultada },
    );
    expect(descartados).toBe(2);
    expect(presupuesto.componentes[0].partidas[0]).toMatchObject({
      valorUnitario: 2_000_000,
      fuentePrecio: { origen: "calculado", referencia: consultada, fecha: FECHA },
    });
    expect(presupuesto.gerencia?.integrantes[0].valorMensual).toBeNull();
  });

  it("al volver a armar deja sin valor los honorarios buscados si el proyecto los tiene que cotizar", () => {
    const anterior = aplicarPrecios(base(), [{ id: "nuevo-3", valor: 8_000_000, incluyeIva: false, url: "https://a.example", fecha: null }], {
      fecha: FECHA,
      verificada: () => true,
    }).presupuesto;
    const honorario = (conHonorarios: boolean) =>
      reutilizarPreciosCalculados(anterior, base(), undefined, conHonorarios).gerencia?.integrantes[0].valorMensual;
    expect(honorario(true)).toBe(8_000_000);
    expect(honorario(false)).toBeNull();
    expect(observacionCargosPorCotizar([])).toEqual([]);
    expect(observacionCargosPorCotizar(preciosPendientes(base()).filter((p) => p.tipo === "integrante"))[0]).toContain("Falta cotizar gerencia: un cargo quedó");
  });

  it("al volver a armar recupera el precio que Hugo ya había buscado, salvo que ahora lo traiga el expediente", () => {
    const anterior: Presupuesto = aplicarPrecios(
      base(),
      [{ id: "nuevo-2", valor: 1_500_000, incluyeIva: false, url: "https://a.example", fecha: null }],
      { fecha: "2026-12-01", verificada: () => true },
    ).presupuesto;

    const sinPrecio = reutilizarPreciosCalculados(anterior, base());
    expect(sinPrecio.componentes[0].partidas[0]).toMatchObject({ valorUnitario: 1_500_000, fuentePrecio: { origen: "calculado", fecha: "2026-12-01" } });

    const conCotizacion = presupuestoDePropuesta(propuesta(), { anterior: null, documentos: DOCUMENTOS, fecha: FECHA, nuevoId: generador() });
    expect(reutilizarPreciosCalculados(anterior, conCotizacion).componentes[0].partidas[0].fuentePrecio?.origen).toBe("expediente");
  });
});

it("al volver a armar conserva el ítem del acuerdo marco y vuelve a buscar el precio vencido", () => {
  const nuevo = presupuestoDePropuesta(propuesta({ componentes: [{ id: null, nombre: "Dotación", partidas: [partida({ valorUnitario: null, referenciaPrecio: null })] }] }), {
    anterior: null, documentos: DOCUMENTOS, fecha: FECHA, nuevoId: generador(),
  });
  const [{ id }] = nuevo.componentes[0].partidas;
  const { presupuesto: anterior } = aplicarPrecios(
    nuevo,
    [{ id, valor: 100, incluyeIva: false, url: "https://a.co", fecha: null, codigoAcuerdo: "101" }],
    { fecha: FECHA, verificada: () => true },
  );
  expect(reutilizarPreciosCalculados(anterior, nuevo).componentes[0].partidas[0]).toMatchObject({ valorUnitario: 100, codigoAcuerdo: "101" });
  expect(reutilizarPreciosCalculados(anterior, nuevo, () => true).componentes[0].partidas[0].valorUnitario).toBeNull();
});
