import { describe, expect, it } from "vitest";
import type { CotizacionPartida, Presupuesto } from "@/db/schema";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { conservarEdicionesDelEquipo } from "./conservar-ediciones";
import { corregirIvaDeCotizaciones, cotizacionesDePropuesta, elegirCotizaciones } from "./cotizaciones";
import { aplicarEdicion } from "./edicion";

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

  it("en educación dice el promedio que pide el Anexo 1", () => {
    const tres = [1, 2, 3].map((n) => cotizacion({ id: String(n), valorUnitario: n * 1_000_000, aplicaIva: false }));
    expect(elegirCotizaciones(con(tres), "educacion").observaciones[0]).toMatch(/promedio.*2\.000\.000/);
    expect(elegirCotizaciones(con(tres.slice(0, 2)), "educacion").observaciones[0]).toContain("no las hay");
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
