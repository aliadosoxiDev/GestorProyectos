import { describe, expect, it } from "vitest";
import type { NumeralCertificado } from "@/db/schema";
import { calcularHoja, type Dato } from "@/features/conversaciones/domain/hoja-calculo";
import { libroCotizacion, tieneCuadroDeCotizacion } from "./libro-cotizacion";

const valores = (fila: readonly Dato[]) => fila.map((c) => !c ? "" : "numero" in c ? c.numero : c.texto);

const n = (titulo: string, columnas: string[], filas: string[][]): NumeralCertificado => ({ titulo, parrafos: [], notas: [], vinetas: [], tabla: { columnas, filas } });
const libro = (...despuesDeFirma: NumeralCertificado[]) => libroCotizacion({ contenido: { numerales: [], despuesDeFirma }, ambito: "Equipos", proyecto: "Dotación" });
const V = ["[valor unitario]", "[IVA]", "[valor total]"];

const cuadro = n("CUADRO DE COTIZACIÓN", ["Ítem", "Descripción", "Unidad", "Cantidad", "Valor unitario antes de IVA", "IVA", "Valor total"], [
  ["1", "Computador de escritorio", "Unidad", "1.600", ...V],
  ["2", "Transporte e instalación", "Global", "[cantidad]", ...V],
  ["", "**Total**", "", "", "", "", "**[valor total]**"],
]);
const ficha = n("1. Computador de escritorio:", ["Característica", "Especificación mínima"], [["Memoria", "16 GB"]]);
const sedes = (titulo: string, item: string, filas: string[][]) => n(titulo, ["Municipio", "Código DANE de la sede", "Sede", item], [...filas, ["Total", "", "", "99"]]);

describe("libroCotizacion", () => {
  it("rehace el cuadro de bienes con marca, IVA por fila y totales por fórmula", () => {
    const [hoja] = libro(cuadro, ficha)!.hojas;
    expect(hoja.columnas.map((c) => c.titulo)).toEqual(["Ítem", "Descripción", "Unidad", "Marca y modelo", "Cantidad", "Valor unitario antes de IVA", "IVA (%)", "Total antes de IVA", "Valor del IVA", "Total con IVA"]);
    expect(hoja.columnas.filter((c) => c.llenar).map((c) => c.titulo)).toEqual(["Marca y modelo", "Valor unitario antes de IVA", "IVA (%)"]);
    // La fila de total de Hugo no va, y lo global cuenta una vez.
    expect(hoja.filas.map(valores).map((f) => [f[1], f[4]])).toEqual([["Computador de escritorio", 1600], ["Transporte e instalación", 1]]);
    const llenas = hoja.filas.map((f) => f.map((v, i) => (i === 5 ? { numero: 1000 } : i === 6 ? { numero: 0.19 } : v)));
    const { total } = calcularHoja(hoja.columnas, llenas, 1);
    expect(total!.at(-1)).toMatchObject({ valor: 1_601_000 * 1.19 });
  });

  it("multiplica por los meses en un servicio y deja a la vista lo que falta", () => {
    const [hoja] = libro(n("Cuadro", ["Perfil", "Tecnología ofertada", "Cantidad de puntos", "Valor mensual por punto antes de IVA", "Meses", "Valor total"], [
      ["20 Mbps", "[fibra / otra]", "127", "[valor]", "10 meses", "[valor]"],
      ["40 Mbps", "[fibra / otra]", "[cantidad]", "[valor]", "10", "[valor]"],
      ["Instalación", "", "308", "[valor]", "hasta 45 días", "[valor]"],
      ["Firewalls", "", "4", "[valor]", "-", "[valor]"],
      ["Costos indirectos e IVA", "", "", "[valor]", "10", "[valor]"],
      ["IVA", "", "", "", "", "[valor]"],
    ]))!.hojas;
    expect(hoja.columnas.find((c) => c.titulo === "Total antes de IVA")?.formula).toBe("{Cantidad} * {Meses} * {Valor mensual antes de IVA}");
    expect(hoja.columnas.find((c) => c.titulo === "Tecnología ofertada")?.llenar).toBe(true);
    expect(hoja.filas.map(valores).map((f) => f.slice(0, 4))).toEqual([["20 Mbps", "", 127, 10], ["40 Mbps", "", "[cantidad]", 10], ["Instalación", "", 308, 1], ["Firewalls", "", 4, 1], ["Costos indirectos", "", 1, 10]]);
  });

  it("une las relaciones de sedes con una columna por ítem y cuenta las sedes de cada municipio", () => {
    const hojas = libro(
      cuadro,
      ficha,
      n("Por municipio", ["Municipio", "Sedes"], [["Apía", "21"]]),
      sedes("Escritorios", "Escritorios", [["Apía", "166045000023", "Principal", "4"], ["Balboa", "166075000011", "Tambores", "3"]]),
      // El mismo código en dos sedes es el de la institución.
      sedes("Portátiles", "Portátiles", [["Apía", "166045000023", "Principal", "2"], ["Apía", "166045000023", "La Estrella", "1.200"]]),
    )!.hojas;
    expect(hojas.map((h) => h.nombre)).toEqual(["Cotización", "Flete por municipio", "Ficha técnica", "Sedes", "Datos de la oferta"]);
    expect(hojas[1].filas.map(valores)).toEqual([["Apía", 2, ""], ["Balboa", 1, ""]]);
    expect(hojas[2].filas.map(valores)).toEqual([["Computador de escritorio", "Memoria", "16 GB", "", ""]]);
    expect(hojas[3].filas.map(valores)).toEqual([
      ["Apía", "166045000023", "Principal", 4, 2],
      ["Apía", "166045000023", "La Estrella", "", 1200],
      ["Balboa", "166075000011", "Tambores", 3, ""],
    ]);
  });

  it("no toma por cuadro un presupuesto con los valores puestos", () => {
    const referencia = n("Presupuesto referencial", ["Componente", "Valor"], [["Terminales", "$9.120.000.000"]]);
    expect(tieneCuadroDeCotizacion({ numerales: [], despuesDeFirma: [referencia] })).toBe(false);
    expect(libro(referencia)).toBeNull();
    expect(libro(referencia, cuadro)!.hojas[0].filas).toHaveLength(2);
  });
});

it("suma miles de equipos en la distribución y conserva el código de la sede como texto", () => {
  const h = libro(cuadro, sedes("Entregas", "Equipos", [
    ["Guática", "00123", "Centro", "1.600"], ["Belén", "00456", "Rural", "2.400"],
  ]))!.hojas.find((h) => h.nombre === "Sedes")!;
  const { celdas, total } = calcularHoja(h.columnas, h.filas, 4);
  expect(celdas[0][1]).toEqual({ texto: "00123" });
  expect(total?.[3]).toMatchObject({ valor: 4000 });
});
