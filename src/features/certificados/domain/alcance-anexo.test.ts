import { describe, expect, it } from "vitest";
import type { ActivoAlcance, FuenteAnexo } from "@/db/schema";
import { fichaConAlcance, libroDelAlcance, resumenCobertura, textoCobertura } from "./alcance-anexo";
import { armarAnexo } from "./anexo";

const activo = (codigo: string, componentes: ActivoAlcance["componentes"], municipio = "Apía"): ActivoAlcance => ({ codigo, nombre: `Sede ${codigo.slice(-2)}`, municipio, grupo: null, componentes, concepto: null, soporte: null });
const portatiles = (cantidad: number | null) => ({ nombre: "Portátiles", cantidad });

const libro = [{ nombre: "Hoja1", filas: [
  ["MUNICIPIO", "CODIGO_DANE", "DANE_ANTERIOR", "SEDE", "HABITABILIDAD"],
  ["APIA", 166045000001, 166045000011, "Uno", "Habitable"],
  ["APIA", 166045000001, 166045000012, "Dos", "No habitable"],
  ["BALBOA", 166075000002, 166075000021, "Tres", "Habitable"],
] }];
const columnas = [["Municipio", "MUNICIPIO"], ["Código institución", "CODIGO_DANE"], ["Código DANE sede", "DANE_ANTERIOR"], ["Sede", "SEDE"]].map(([titulo, origen]) => ({ titulo, origen }));
const fuente: FuenteAnexo = { titulo: "Anexo A", documento: "Sedes.xlsx", hoja: null, columnas, complemento: null, columnaParaLaEntidad: "Validación" };
const complemento = { documento: "Geo.xlsx", hoja: null, clave: ["DANE_ANTERIOR"], claveComplemento: ["DANE"], columnas: [{ titulo: "Coordenadas", origen: "GEO" }] };
const geo = [{ nombre: "Hoja1", filas: [["DANE", "GEO"], [166045000011, "5.1, -75.9"], [166045000012, "5.2, -75.8"]] }];

const alcance = [activo("166045000011", [portatiles(9)]), activo("166045000012", [{ nombre: "Escritorio", cantidad: 40 }, portatiles(null)])];

describe("anexo con el alcance confirmado", () => {
  it("deja solo sus sedes, con lo que recibe cada una antes de la columna de la entidad", () => {
    expect(armarAnexo(fuente, libro, null, alcance)).toMatchObject({
      columnas: ["No.", "Municipio", "Código DANE institución", "Código DANE sede", "Sede", "Escritorio", "Portátiles", "Validación"].map((c) => (c === "Código DANE institución" ? "Código institución" : c)),
      filas: [
        [1, "APIA", "166045000001", "166045000011", "Uno", null, 9, null],
        [2, "APIA", "166045000001", "166045000012", "Dos", 40, "Cantidad por confirmar", null],
      ],
      avisos: [],
    });
  });

  it("manda sobre el filtro que haya puesto Hugo y no avisa de sedes que ya no van", () => {
    const conFiltro = { ...fuente, complemento, filtro: [{ columna: "Sede", valores: ["Uno"] }] };
    const tabla = armarAnexo(conFiltro, libro, geo, alcance);
    expect(tabla).toMatchObject({ avisos: [], filas: { length: 2 } });
    // Sin alcance, el mismo libro avisa de la sede de Balboa, que no tiene coordenadas.
    expect(armarAnexo({ ...fuente, complemento }, libro, geo)).toMatchObject({ avisos: [expect.stringContaining("1 filas no tienen pareja")], filas: { length: 3 } });
  });

  it("no arma un anexo con menos sedes de las que confirmó el equipo, ni sin sus códigos", () => {
    const conOtra = [...alcance, activo("166318000099", [])];
    expect(armarAnexo(fuente, libro, null, conOtra)).toEqual({ error: expect.stringMatching(/faltan 1 de 3.*Sede 99 \(166318000099\)/) });
    expect(armarAnexo({ ...fuente, columnas: [columnas[0], columnas[2], columnas[3]] }, libro, null, [activo("5", [])])).toEqual({ error: expect.stringContaining("Ninguna columna") });
  });

  it("si el libro ya traía el componente, vale la cantidad del alcance", () => {
    const conPortatiles = [{ nombre: "Hoja1", filas: libro[0].filas.map((f, i) => [...f, i === 0 ? "PORTATILES" : 99]) }];
    const tabla = armarAnexo({ ...fuente, columnas: [...columnas, { titulo: "Portátiles", origen: "PORTATILES" }] }, conPortatiles, null, [alcance[0]]);
    expect(tabla).toMatchObject({ columnas: ["No.", "Municipio", "Código institución", "Código DANE sede", "Sede", "Portátiles", "Validación"], filas: [[1, "APIA", "166045000001", "166045000011", "Uno", 9, null]] });
  });

  it("sin alcance el anexo queda como antes", () => {
    expect(armarAnexo(fuente, libro, null)).toMatchObject({ columnas: { length: 6 }, filas: { length: 3 } });
  });
});

describe("tablas de otro libro", () => {
  const codigos = ["166045000011", "166045000012", "166075000021"];
  const listado = { columnas: ["DANE", "PORTATILES"], filas: codigos.map((c, i) => [c, i + 1]) };

  it("deja solo las sedes del alcance y dice cuántas salieron", () => {
    expect(libroDelAlcance(listado, alcance)).toEqual({ libro: { ...listado, filas: listado.filas.slice(0, 2) }, fuera: 1 });
  });

  it("no toca un libro que no va por sede, aunque un consecutivo coincida", () => {
    const catalogo = { columnas: ["No.", "Ítem"], filas: [[5, "Portátil"], [6, "Monitor"], [7, "Regleta"], [8, "Mueble"], [9, "Cable"]] };
    expect(libroDelAlcance(catalogo, [activo("5", []), activo("20", []), activo("21", [])])).toEqual({ libro: catalogo, fuera: 0 });
    expect(libroDelAlcance(listado, [])).toEqual({ libro: listado, fuera: 0 });
  });
});

it("los activos afectados de la ficha salen del alcance", () => {
  const otra = { campo: "Entidad" as const, valor: "Gobernación", fuente: "Ficha del proyecto", ubicacion: "Entidad" };
  const vieja = { campo: "Activos afectados" as const, valor: "306 sedes", fuente: "Idea aprobada", ubicacion: "Resumen" };
  expect(fichaConAlcance([vieja, otra], { municipios: [], alcance }, "sedes")).toEqual([otra, expect.objectContaining({ campo: "Activos afectados", valor: resumenCobertura(alcance, "sedes") })]);
  expect(resumenCobertura(alcance, "sedes")).toBe("2 sedes en 1 municipio. Escritorio: 40 en 1. Portátiles: 9 en 2, con cantidades por confirmar");
  expect(fichaConAlcance([vieja], { municipios: ["Apía"], alcance: [] }, "sedes")).toEqual([vieja]);
  const doce = { campo: "Municipios" as const, valor: "Apía y Balboa, 12 municipios", fuente: "Idea aprobada", ubicacion: "Resumen" };
  expect(fichaConAlcance([doce], { municipios: ["Apía"], alcance }, "sedes")).toEqual([expect.objectContaining({ campo: "Municipios", valor: "Apía" }), expect.objectContaining({ campo: "Activos afectados" })]);
  expect(textoCobertura([])).toBe("");
});
