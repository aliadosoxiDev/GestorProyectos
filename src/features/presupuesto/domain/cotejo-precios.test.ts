import { describe, expect, it } from "vitest";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { cotejarPrecios, observacionesDobleConteo, observacionPaquetesConSusPartes, paquetesConSusPartes, preciosSinComprobar } from "./cotejo-precios";
import type { PropuestaPresupuesto } from "./propuesta";

const SANTA_ROSA = [{ nombre: "Cotizaciones/ACTUALIZADAS.pdf", texto: "1 | 120GC | 1.00 | und | 1,092,000,000.00\nADICIONAR IVA 19%\nVALOR TOTAL ITEM 2 $ 1.450.000.000 INCLUIDO IVA (19%)\nItem 2 | 1 | $ 1.100.000.000" }];
const AULAS = [
  {
    nombre: "Aulas.pdf",
    texto: "TOTAL APROPIACIÓN | 378 | $ 2.527.731 | $ 480.269 | $ 3.008.000 | $ 1.137.024.000\n378 | $ 6.386.000,00 | $ 465.500,00 | $ 6.851.500,00\nTOTAL TECNOLOGÍA | $ 7.930.214 | $ 1.484.853 | $ 9.415.067\n$ 16.843.945 | $ 2.430.622 | $ 19.274.567 | $ 7.285.786.312",
  },
];
type Cotizacion = PropuestaPresupuesto["componentes"][number]["partidas"][number]["cotizaciones"][number];

function cotejadas(textos: typeof AULAS, cantidad: number, ...lista: Partial<Cotizacion>[]) {
  const cotizaciones = lista.map((c) => ({ proveedor: "P", iva: "aparte", diferencia: null, alcance: "completo", referencia: textos[0].nombre, ...c }));
  const propuesta = { componentes: [{ id: null, nombre: "C", partidas: [{ llevaAiu: false, valorUnitario: null, referenciaPrecio: null, cantidad, cotizaciones }] }] } as unknown as PropuestaPresupuesto;
  return cotejarPrecios(propuesta, textos).componentes[0].partidas[0].cotizaciones;
}

describe("cotejarPrecios", () => {
  it("devuelve el precio impreso si Hugo ya le había quitado el IVA, y cree lo que dice el renglón", () => {
    expect(cotejadas(SANTA_ROSA, 1, { valorUnitario: 1_218_487_395, iva: "incluido" }, { valorUnitario: 1_450_000_000 }, { valorUnitario: 1_092_000_000 }, { valorUnitario: 924_369_748 })).toMatchObject([
      { valorUnitario: 1_450_000_000, iva: "incluido" },
      { valorUnitario: 1_450_000_000, iva: "incluido" },
      { valorUnitario: 1_092_000_000, iva: "aparte" },
      { valorUnitario: 1_100_000_000, iva: "aparte" },
    ]);
  });

  it("recupera los miles perdidos y acepta un unitario que solo sale del total", () => {
    expect(cotejadas(AULAS, 378, { valorUnitario: 19_275, iva: "incluido" }, { valorUnitario: 3_007_999.9, iva: "incluido" })).toMatchObject([{ valorUnitario: 19_274_567 }, { alcance: "completo" }]);
  });

  it("saca el unitario cuando Hugo da el total de la fila, también si son varios años", () => {
    const doc = [{ nombre: "Nucleo.pdf", texto: "2 | 378 | $49.000,00 | $ 18.522.000,00 | $ 74.088.000,00\n8 | APP | 9.836 | $ 16.100,00 | $ 158.359.600,00 | $ 633.438.400,00\n9 | 1 | $ 5.000.000" }];
    const unitario = (cantidad: number, valorUnitario: number) => cotejadas(doc, cantidad, { valorUnitario, iva: "incluido" })[0].valorUnitario;
    expect(unitario(378, 74_088_000)).toBe(196_000);
    expect(unitario(378, 74_088_000 / 1.19)).toBe(196_000);
    expect(unitario(9836, 633_438_400)).toBe(64_400);
    expect(unitario(378, 49_000)).toBe(49_000);
    // Otra cantidad: la fila no prueba nada.
    expect(unitario(377, 74_088_000)).toBe(74_088_000);
  });

  it("una cotización que no está en el documento no le gana a una comprobada", () => {
    const [mala, buena] = cotejadas(SANTA_ROSA, 1, { valorUnitario: 402_016_807 }, { valorUnitario: 1_092_000_000 });
    expect(mala).toMatchObject({ alcance: "parcial", valorUnitario: 402_016_807 });
    expect(buena.alcance).toBe("completo");
    expect(cotejadas(SANTA_ROSA, 1, { valorUnitario: 402_016_807 })[0].alcance).toBe("completo");
  });
});

it("encuentra el documento de un precio sin cita si solo uno trae esa cifra", () => {
  const cita = (textos: typeof AULAS) => cotejadas(textos, 378, { valorUnitario: 19_274_567, referencia: "" })[0].referencia;
  expect(cita(AULAS)).toBe("Aulas.pdf");
  expect(cita([...AULAS, { ...AULAS[0], nombre: "Copia.pdf" }])).toBe("");
});

it("avisa cuando se cobra el paquete y una de sus partes", () => {
  const fuentePrecio = { origen: "expediente" as const, referencia: "Aulas.pdf, pág. 30", fecha: null };
  const item = (id: string, valorUnitario: number, aplicaIva: boolean) => partida({ id, concepto: id, valorUnitario, aplicaIva, cantidad: 378, fuentePrecio });
  const con = (...partidas: ReturnType<typeof item>[]) => ({ ...presupuestoCompleto, componentes: [{ id: "c", nombre: "C", partidas }] });
  for (const formacion of [item("Formación", 3_008_000, false), item("Formación", 2_527_731, true)]) {
    const observaciones = observacionesDobleConteo(con(item("Ambiente", 19_274_567, false), formacion), AULAS);
    expect(observaciones).toHaveLength(1);
    expect(observaciones[0]).toMatch(/^"Formación" puede estar contado dos veces.*1\.137\.02/);
  }
  // La formación con otro proveedor, y la del paquete en sus otras cotizaciones.
  const itm = { ...item("Formación", 2_800_000, false), fuentePrecio: { ...fuentePrecio, referencia: "ITM.pdf" }, cotizaciones: [{ id: "q", proveedor: "Aulas", valorUnitario: 2_527_731.09, aplicaIva: true, cumple: true, motivo: null, referencia: "Aulas.pdf" }] };
  expect(observacionesDobleConteo(con(item("Ambiente", 19_274_567, false), itm), AULAS)).toHaveLength(1);
  // Las tres partes por separado son la oferta completa, sin repetir.
  expect(observacionesDobleConteo(con(item("Formación", 3_008_000, false), item("Equipos", 9_415_067, false), item("Software", 6_851_500, false)), AULAS)).toEqual([]);
});

it("avisa cuando el paquete va con las partes de quienes solo cotizaron una parte", () => {
  const textos = ["Aulas.pdf", "AZ.pdf", "Nucleo.pdf"].map((nombre) => ({ nombre, texto: "" }));
  const fuente = (referencia: string) => ({ origen: "expediente" as const, referencia, fecha: null });
  const cotizacion = (referencia: string, cumple: boolean, motivo = "Solo equipos") => ({ id: referencia, proveedor: referencia, valorUnitario: 9_000_000, aplicaIva: true, cumple, motivo: cumple ? null : motivo, referencia });
  const item = (concepto: string, referencia: string, cotizaciones: ReturnType<typeof cotizacion>[] = []) => partida({ id: concepto, concepto, valorUnitario: 1_000_000, cantidad: 378, fuentePrecio: fuente(referencia), cotizaciones });
  const hallados = (...partidas: ReturnType<typeof item>[]) => paquetesConSusPartes({ ...presupuestoCompleto, componentes: [{ id: "c", nombre: "C", partidas }] }, textos);
  const sueltos = [item("Teclado", "AZ.pdf, pág. 5"), item("Licencia", "Nucleo.pdf, pág. 2")];
  const parciales = [cotizacion("AZ.pdf", false), cotizacion("Nucleo.pdf", false)];

  expect(hallados(item("Ambiente", "Aulas.pdf", parciales), ...sueltos)).toEqual([{ paquete: "Ambiente", partes: ["Teclado", "Licencia"] }]);
  expect(observacionPaquetesConSusPartes({ ...presupuestoCompleto, componentes: [{ id: "c", nombre: "C", partidas: [item("Ambiente", "Aulas.pdf", parciales), ...sueltos] }] }, textos)[0]).toContain('"Teclado", "Licencia"');
  // El paquete solo, ofertas que sí cumplen, una sola parte, o todas las ofertas en un mismo archivo.
  expect(hallados(item("Ambiente", "Aulas.pdf", parciales))).toEqual([]);
  expect(hallados(item("Ambiente", "Aulas.pdf", [cotizacion("AZ.pdf", true), cotizacion("Nucleo.pdf", true)]), ...sueltos)).toEqual([]);
  expect(hallados(item("Ambiente", "Aulas.pdf", parciales), sueltos[0])).toEqual([]);
  expect(hallados(item("Motoniveladora", "AZ.pdf", [cotizacion("AZ.pdf", false)]), sueltos[0], item("Excavadora", "AZ.pdf"))).toEqual([]);
});

it("un cuadro que trae el valor, su IVA y la suma dice que el IVA va aparte", () => {
  const texto = "Tab 10.1 37 SAMSUNG $ 1.874.565 $ 356.167 $ 2.230.732 $ 82.537.097";
  const [q] = cotejadas([{ nombre: "Estudio.pdf", texto }], 37, { valorUnitario: 1_874_565, iva: "incluido" });
  expect(q).toMatchObject({ valorUnitario: 1_874_565, iva: "aparte" });
  const [suma] = cotejadas([{ nombre: "Estudio.pdf", texto }], 37, { valorUnitario: 2_230_732, iva: "incluido" });
  expect(suma.iva).toBe("incluido");
});

it("nombra el ítem cuyo precio no está en el documento", () => {
  const con = (valorUnitario: number, cotizaciones: object[] = []) =>
    ({ componentes: [{ id: null, nombre: "C", partidas: [{ concepto: "Ambiente", llevaAiu: false, valorUnitario, iva: "incluido", referenciaPrecio: "Aulas.pdf", cantidad: 378, cotizaciones }] }] }) as unknown as PropuestaPresupuesto;
  expect(preciosSinComprobar(con(16_247_517), AULAS)).toEqual(["Ambiente"]);
  expect(preciosSinComprobar(con(19_274_567), AULAS)).toEqual([]);
  expect(preciosSinComprobar(con(1, [{ proveedor: "Aulas", valorUnitario: 19_274_567, iva: "incluido", alcance: "completo", referencia: "Aulas.pdf" }]), AULAS)).toEqual([]);
  // Un documento sin texto no se puede cotejar.
  expect(preciosSinComprobar(con(16_247_517), [{ nombre: "Aulas.pdf", texto: null as unknown as string }])).toEqual([]);
});
