import { describe, expect, it } from "vitest";
import type { CotizacionPartida, Presupuesto } from "@/db/schema";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { conservarEdicionesDelEquipo } from "./conservar-ediciones";
import { corregirIvaDeCotizaciones, cotizacionesDePropuesta, elegirCotizaciones } from "./cotizaciones";
import { aplicarEdicion } from "./edicion";
import { presupuestoSchema } from "../schemas";

const cotizacion = (datos: Partial<CotizacionPartida>): CotizacionPartida => ({
  id: "a", proveedor: "Gecolsa", valorUnitario: 1_000_000, aplicaIva: true, cumple: true, motivo: null, referencia: "Gecolsa.pdf, pág. 1", ...datos,
});
const con = (cotizaciones: CotizacionPartida[], datos = {}): Presupuesto => ({
  ...presupuestoCompleto,
  componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida({ valorUnitario: null, fuentePrecio: null, cotizaciones, ...datos })] }],
});
const item = (p: Presupuesto) => p.componentes[0].partidas[0];

describe("elegirCotizaciones", () => {
  it("usa la más barata que cumple, comparando con IVA, y deja las demás", () => {
    const { presupuesto, observaciones } = elegirCotizaciones(
      con([
        cotizacion({}),
        // Sin IVA parece más cara, y con el IVA de la otra es la más barata.
        cotizacion({ id: "b", proveedor: "Navitrans", valorUnitario: 1_100_000, aplicaIva: false, referencia: "Navitrans.pdf" }),
        cotizacion({ id: "c", proveedor: "Engenius", valorUnitario: 500_000, cumple: false, motivo: "No trae el software.", referencia: "Engenius.pdf" }),
      ]),
      "transporte",
    );
    expect(item(presupuesto)).toMatchObject({ valorUnitario: 1_100_000, aplicaIva: false, proveedor: "Navitrans", fuentePrecio: { origen: "expediente", referencia: "Navitrans.pdf" } });
    expect(item(presupuesto).cotizaciones?.map((c) => c.id)).toEqual(["a", "c"]);
    expect(observaciones[0]).toContain("la más barata que cumple");
    expect(observaciones[0]).toContain("no cumple: No trae el software)");
    expect(observaciones[0]).not.toContain("promedio");
  });

  it("si ninguna cumple no escoge", () => {
    const { presupuesto, observaciones } = elegirCotizaciones(con([cotizacion({ cumple: false })]), null);
    expect(item(presupuesto).valorUnitario).toBeNull();
    expect(observaciones[0]).toContain("Ninguna cotización");
  });

  const tres = [1, 2, 3].map((n) => cotizacion({ id: String(n), proveedor: `Empresa ${n}`, valorUnitario: n * 1_000_000, referencia: `Oferta ${n}.pdf` }));

  it("en educación usa el promedio de tres proveedores y deja elegir uno", () => {
    const { presupuesto, observaciones } = elegirCotizaciones(con([...tres, cotizacion({ id: "x", proveedor: "Parcial", valorUnitario: 10, cumple: false })]), "educacion");
    expect(item(presupuesto)).toMatchObject({ valorUnitario: 2_000_000, aplicaIva: true, proveedor: "Promedio de 3 cotizaciones", fuentePrecio: { origen: "expediente", referencia: "Promedio de 3 cotizaciones: Oferta 1.pdf. Oferta 2.pdf. Oferta 3.pdf" } });
    expect(item(presupuesto).cotizaciones).toHaveLength(4);
    expect(observaciones[0]).toMatch(/promedio de 3.*2\.380\.000.*no cumplen: Parcial/);
    // El promedio queda en la lista, para poder volver a él.
    const paula = { origen: "equipo" as const, referencia: "Paula", fecha: null };
    const cambiado = aplicarEdicion(presupuesto, { campo: "usar_cotizacion", partidaId: "p1", cotizacionId: "3" }, paula, () => "prom")!;
    expect(item(cambiado)).toMatchObject({ valorUnitario: 3_000_000, proveedor: "Empresa 3" });
    const devuelto = aplicarEdicion(cambiado, { campo: "usar_cotizacion", partidaId: "p1", cotizacionId: "prom" }, paula, () => "n")!;
    expect(item(devuelto)).toMatchObject({ valorUnitario: 2_000_000, proveedor: "Promedio de 3 cotizaciones" });
  });

  it("sin tres proveedores distintos usa la más barata y lo dice", () => {
    for (const lista of [tres.slice(0, 2), [...tres.slice(0, 2), cotizacion({ id: "r", proveedor: "EMPRESA 1 S.A.S.", valorUnitario: 1_500_000 })]]) {
      const { presupuesto, observaciones } = elegirCotizaciones(con(lista), "educacion");
      expect(item(presupuesto).proveedor).toBe("Empresa 1");
      expect(observaciones[0]).toContain("no las hay");
    }
    expect(item(elegirCotizaciones(con(tres), "transporte").presupuesto).proveedor).toBe("Empresa 1");
  });

  it("si solo unas pagan IVA promedia lo que cuestan con él", () => {
    const { presupuesto } = elegirCotizaciones(con([tres[0], tres[1], { ...tres[2], aplicaIva: false }]), "justicia");
    expect(item(presupuesto).aplicaIva).toBe(true);
    expect(item(presupuesto).valorUnitario! * 1.19).toBeCloseTo((1_190_000 + 2_380_000 + 3_000_000) / 3, 0);
  });

  it("Colombia Compra es el tope y no entra en el promedio", () => {
    const cce = cotizacion({ id: "cce", proveedor: "Colombia Compra Eficiente", valorUnitario: 1_800_000, referencia: "Estudio.xlsx" });
    const { presupuesto } = elegirCotizaciones(con([...tres, cce]), "educacion");
    expect(item(presupuesto)).toMatchObject({ valorUnitario: 2_000_000, topeAcuerdo: { valorUnitario: 1_800_000, aplicaIva: true, referencia: "Estudio.xlsx" } });
    expect(item(presupuesto).cotizaciones?.map((c) => c.id)).toEqual(["1", "2", "3"]);
    expect(presupuestoSchema.parse(presupuesto).componentes[0].partidas[0].topeAcuerdo).toBeDefined();
    // Solo, es la única referencia de precio.
    expect(item(elegirCotizaciones(con([cce]), "educacion").presupuesto).valorUnitario).toBe(1_800_000);
    const sinComprobar = elegirCotizaciones(con([...tres, { ...cce, cumple: false, motivo: "Otra ficha" }]), "educacion");
    expect(item(sinComprobar.presupuesto).topeAcuerdo).toBeUndefined();
    expect(sinComprobar.observaciones[0]).toContain("no se tomó como tope: Otra ficha");
  });

  it("corrige antes el IVA de cada una con su documento", () => {
    // Hugo le descontó el IVA a un precio que ya venía sin él: parecía la más barata.
    const presupuesto = con([
      cotizacion({ valorUnitario: 840_336, referencia: "Gecolsa.pdf" }),
      cotizacion({ id: "b", proveedor: "Navitrans", valorUnitario: 900_000, referencia: "Navitrans.pdf" }),
    ], { cantidad: 1 });
    const { presupuesto: corregido } = corregirIvaDeCotizaciones(presupuesto, [{ nombre: "Gecolsa.pdf", texto: "Subtotal 1.000.000\nIVA 190.000\nTotal 1.190.000" }]);
    expect(item(corregido).cotizaciones![0].valorUnitario).toBeCloseTo(1_000_000, -1);
    expect(item(elegirCotizaciones(corregido, null).presupuesto).proveedor).toBe("Navitrans");
  });
});

it("no toma como tope una columna corrida del cuadro comparativo", () => {
  // Medio Atrato: Colombia Compra no traía la ofimática ni la instalación.
  const oferta = (proveedor: string, valorUnitario: number) => cotizacion({ id: proveedor, proveedor, valorUnitario });
  const ofimatica = elegirCotizaciones(con([oferta("Districom", 524_800), oferta("Spectra", 849_000), oferta("Tek", 820_000), oferta("Colombia Compra Eficiente", 731_267)]), "educacion");
  expect(item(ofimatica.presupuesto)).toMatchObject({ valorUnitario: 731_266.67 });
  expect(item(ofimatica.presupuesto).topeAcuerdo).toBeUndefined();
  expect(ofimatica.observaciones[0]).toContain("otra columna");
  const instalacion = elegirCotizaciones(con([oferta("Wireless", 4_500_000), oferta("Colombia Compra Eficiente", 3_950_000), oferta("Ecomil", 4_225_000)]), "educacion");
  expect(item(instalacion.presupuesto).topeAcuerdo).toBeUndefined();
  const conParcial = elegirCotizaciones(con([oferta("Wireless", 4_500_000), oferta("Colombia Compra Eficiente", 3_950_000), { ...oferta("Ecomil", 4_225_000), cumple: false }]), "educacion");
  expect(item(conParcial.presupuesto).topeAcuerdo).toBeUndefined();
});

it("solo entran las cotizaciones que citan un documento del expediente", () => {
  const propuesta = { ...cotizacion({}), iva: "aparte" as const, diferencia: null, alcance: "completo" as const };
  expect(cotizacionesDePropuesta([propuesta, { ...propuesta, referencia: "internet" }], ["Cotizaciones/Gecolsa.pdf"], () => "n")).toHaveLength(1);
  // Una diferencia que no quita nada no la descarta: "la formación va integrada" dejó a Córdoba sin precio.
  expect(cotizacionesDePropuesta([{ ...propuesta, diferencia: "Integra la formación." }], ["Gecolsa.pdf"], () => "n")[0]).toMatchObject({ cumple: true, motivo: null });
  expect(cotizacionesDePropuesta([{ ...propuesta, diferencia: "El software de aula.", alcance: "parcial" }], ["Gecolsa.pdf"], () => "n")[0]).toMatchObject({ cumple: false, motivo: "El software de aula." });
});

it("el equipo cambia de cotización y se respeta al volver a armar", () => {
  const paula = { origen: "equipo" as const, referencia: "Paula", fecha: "2026-12-27" };
  const inicial = elegirCotizaciones(con([cotizacion({}), cotizacion({ id: "b", proveedor: "Navitrans", valorUnitario: 1_500_000, referencia: "Navitrans.pdf" })]), null).presupuesto;
  const cambiado = aplicarEdicion(inicial, { campo: "usar_cotizacion", partidaId: "p1", cotizacionId: "b" }, paula, () => "n")!;
  expect(item(cambiado)).toMatchObject({ valorUnitario: 1_500_000, proveedor: "Navitrans", fuentePrecio: { origen: "equipo", referencia: "Navitrans.pdf. La eligió Paula" } });
  expect(item(cambiado).cotizaciones).toMatchObject([{ id: "n", proveedor: "Gecolsa", valorUnitario: 1_000_000 }]);
  expect(item(conservarEdicionesDelEquipo(cambiado, inicial))).toMatchObject({ proveedor: "Navitrans", cotizaciones: [{ proveedor: "Gecolsa" }] });
  expect(aplicarEdicion(inicial, { campo: "usar_cotizacion", partidaId: "p1", cotizacionId: "z" }, paula)).toBeNull();
});

it("Hugo copia el precio impreso y el código le quita el IVA que ya trae", () => {
  // Santa Rosa: Gecolsa pide adicionar el IVA y A. S. R. ya lo incluye, en el mismo archivo.
  const de = (iva: "aparte" | "incluido" | "no_paga", valorUnitario: number) =>
    cotizacionesDePropuesta([{ proveedor: "P", valorUnitario, iva, diferencia: null, alcance: "completo" as const, referencia: "Gecolsa.pdf" }], ["Gecolsa.pdf"], () => "n")[0];
  expect(de("aparte", 1_092_000_000)).toMatchObject({ valorUnitario: 1_092_000_000, aplicaIva: true });
  expect(de("no_paga", 2_800_000)).toMatchObject({ valorUnitario: 2_800_000, aplicaIva: false });
  const incluido = de("incluido", 1_450_000_000);
  expect(incluido.aplicaIva).toBe(true);
  expect(incluido.valorUnitario * 1.19).toBeCloseTo(1_450_000_000, 1);
});
