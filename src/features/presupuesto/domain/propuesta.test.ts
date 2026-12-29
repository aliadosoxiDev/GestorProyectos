import { describe, expect, it } from "vitest";
import type { Presupuesto } from "@/db/schema";
import {
  aplicarPrecios,
  observacionAiu,
  observacionCargosPorCotizar,
  observacionPreciosSinDocumento,
  preciosPendientes,
  presupuestoDePropuesta,
  reutilizarPreciosCalculados,
  type PropuestaPresupuesto,
} from "./propuesta";
import { calcularPresupuesto } from "./calculo";
import { obraSinPrecio, observacionSinPresupuestar, sinPresupuestar } from "./propuesta";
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

describe("precios que citan el documento sin su carpeta", () => {
  const documentos = ["Cotizaciones/COTIZACIONES ACTUALIZADAS.pdf"];
  const con = (referenciaPrecio: string | null) =>
    propuesta({ componentes: [{ id: null, nombre: "Maquinaria", partidas: [partida({ concepto: "Motoniveladora", valorUnitario: 1_092_000_000, referenciaPrecio })] }] });

  it("conserva el precio y no avisa", () => {
    const p = con("COTIZACIONES ACTUALIZADAS.pdf, página 1");
    const [item] = presupuestoDePropuesta(p, { anterior: null, documentos, fecha: FECHA, nuevoId: generador() }).componentes[0].partidas;
    expect(item.valorUnitario).toBe(1_092_000_000);
    expect(item.fuentePrecio?.origen).toBe("expediente");
    expect(observacionPreciosSinDocumento(p, documentos)).toEqual([]);
  });

  it("dice cuál precio no usó por no traer su documento", () => {
    expect(observacionPreciosSinDocumento(con(null), documentos)[0]).toContain('"Motoniveladora"');
  });
});

describe("AIU de la obra", () => {
  const DOCS = [...DOCUMENTOS, "Presupuesto de obra/22 5 Calculo AIU Segovia.pdf"];
  // Segovia: el documento imprime 19,97 % y trae el valor exacto.
  const aiu = {
    porcentajeAdministracion: 0.1997,
    valorAdministracion: 300_929_738,
    porcentajeImprevistos: 0.02,
    valorImprevistos: 30_142_559,
    porcentajeUtilidad: 0.05,
    valorUtilidad: 75_356_399,
    referencia: "22 5 Calculo AIU Segovia.pdf, pág. 1",
  };
  const conObra = (datos: Partial<PropuestaPresupuesto> = {}) =>
    propuesta({
      componentes: [
        {
          id: null,
          nombre: "Adecuación",
          partidas: [
            partida({ concepto: "Obra", cantidad: 1, valorUnitario: 1_507_127_973, iva: "aparte", llevaAiu: true }),
            partida({ concepto: "Plan de manejo ambiental", cantidad: 1, valorUnitario: 12_013_500, iva: "no_paga" }),
          ],
        },
      ],
      aiu,
      ...datos,
    });
  const armar = (p: PropuestaPresupuesto) => presupuestoDePropuesta(p, { anterior: null, documentos: DOCS, fecha: FECHA, nuevoId: generador() });

  it("da al peso lo del ingeniero aunque el porcentaje venga redondeado, y solo sobre la obra", () => {
    const p = armar(conObra());
    expect(presupuestoSchema.safeParse(p).success).toBe(true);
    expect(p.componentes[0].partidas.map((i) => [i.llevaAiu ?? false, i.aplicaIva])).toEqual([[true, false], [false, false]]);
    expect(Math.abs(calcularPresupuesto(p).aiu!.total - 420_746_412)).toBeLessThan(2);
    expect(observacionAiu(conObra(), p)).toEqual([]);
  });

  it("sin documento no pone porcentajes, y sin obra no pone AIU", () => {
    expect(armar(conObra({ aiu: { ...aiu, referencia: "Lo usual" } })).aiu).toEqual({ administracion: null, imprevistos: null, utilidad: null, fuente: null });
    expect(armar(conObra({ aiu: null })).aiu).toMatchObject({ administracion: null });
    expect(armar(propuesta()).aiu).toBeUndefined();
  });

  it("marca la obra por la base del documento cuando Hugo no la marcó o marcó de más", () => {
    for (const marcas of [[false, false], [true, true]]) {
      const p = conObra();
      p.componentes[0].partidas.forEach((x, i) => (x.llevaAiu = marcas[i]));
      const armado = armar(p);
      expect(armado.componentes[0].partidas.map((x) => x.llevaAiu ?? false)).toEqual([true, false]);
      expect(Math.abs(calcularPresupuesto(armado).aiu!.total - 420_746_412)).toBeLessThan(2);
      expect(observacionAiu(p, armado)).toEqual([]);
    }
    // En San Rafael toda la obra estaba en varios componentes y los planes en otro.
    const p = conObra();
    p.componentes = [
      { id: null, nombre: "Pavimento", partidas: [partida({ cantidad: 1, valorUnitario: 1_000_000_000 })] },
      { id: null, nombre: "Drenaje", partidas: [partida({ cantidad: 1, valorUnitario: 507_127_973 })] },
      { id: null, nombre: "Planes", partidas: [partida({ cantidad: 1, valorUnitario: 80_000_000 }), partida({ cantidad: 1, valorUnitario: 60_000_000 })] },
    ];
    expect(armar(p).componentes.map((c) => c.partidas.every((x) => x.llevaAiu))).toEqual([true, true, false]);
  });

  it("si ninguna suma da la base del documento no adivina, y avisa", () => {
    const p = conObra();
    p.componentes[0].partidas[0].cantidad = 2;
    expect(observacionAiu(p, armar(p))[0]).toContain("Revisa qué ítems llevan AIU");
    p.componentes[0].partidas.forEach((i) => (i.llevaAiu = false));
    expect(observacionAiu(p, armar(p), DOCS)[0]).toContain("no quedó completo");
  });

  it("un capítulo de obra sin valor se le pide a Hugo y no se busca en internet", () => {
    const p = conObra();
    Object.assign(p.componentes[0].partidas[0], { unidad: "Gl", valorUnitario: null });
    Object.assign(p.componentes[0].partidas[1], { valorUnitario: null });
    const armado = armar(p);
    expect(obraSinPrecio(armado)).toEqual(["Obra, de Adecuación"]);
    expect(preciosPendientes(armado).filter((x) => x.tipo === "partida").map((x) => x.nombre)).toEqual(["Plan de manejo ambiental"]);
  });

  it("avisa si el expediente trae el AIU y Hugo lo dejó vacío", () => {
    // Segovia: citó el documento del AIU y dejó los porcentajes en null. Faltaban $420 millones sin aviso.
    const vacio = { ...aiu, porcentajeAdministracion: null, valorAdministracion: null, porcentajeImprevistos: null, valorImprevistos: null, porcentajeUtilidad: null, valorUtilidad: null };
    for (const p of [conObra({ aiu: vacio }), conObra({ aiu: null })]) expect(observacionAiu(p, armar(p), DOCS)[0]).toContain("no quedó completo");
    expect(observacionAiu(conObra(), armar(conObra()), DOCS)).toEqual([]);
    expect(observacionAiu(propuesta(), armar(propuesta()), DOCUMENTOS)).toEqual([]);
  });
});

it("no suma el flete si el precio ya incluye la entrega", () => {
  const fletes = [true, false].map((precioIncluyeEntrega) => {
    const p = propuesta({ componentes: [{ id: null, nombre: "Dotación", partidas: [partida({ precioIncluyeEntrega, flete: 457_623_727 })] }] });
    return presupuestoDePropuesta(p, { anterior: null, documentos: DOCUMENTOS, fecha: FECHA, nuevoId: generador() }).componentes[0].partidas[0].flete;
  });
  expect(fletes).toEqual([0, 457_623_727]);
});

it("dice qué anotó Hugo por presupuestar y no quedó como ítem", () => {
  const p = propuesta({
    porPresupuestar: ["Valor de pólizas de los equipos", "Motoniveladora", "Retroexcavadora", "Excavadora hidráulica"],
    componentes: [{ id: null, nombre: "Banco de maquinaria", partidas: [partida({ concepto: "Motoniveladora articulada" })] }],
  });
  expect(sinPresupuestar(p)).toEqual(["Retroexcavadora", "Excavadora hidráulica"]);
  expect(observacionSinPresupuestar(p)[0]).toContain("incompleto");
  // Santa Rosa salió una vez en cero, sin ítems y sin lista.
  expect(sinPresupuestar({ porPresupuestar: [], componentes: [] })).toHaveLength(1);
  p.componentes[0].partidas.push(partida({ concepto: "Retroexcavadora cargador" }), partida({ concepto: "Excavadora" }));
  expect(observacionSinPresupuestar(p)).toEqual([]);
});
