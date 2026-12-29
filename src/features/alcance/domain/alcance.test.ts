import { describe, expect, it } from "vitest";
import type { ActivoAlcance } from "@/db/schema";
import { aplicarDiferencia, compararAlcances, municipioOficial, resumenDiferencia, totalesPorComponente } from "./alcance";
import { alcanceDesdeLibro, type LecturaLibro } from "./desde-libro";
import { editarAlcance } from "./editar";

const sede = (codigo: string, datos: Partial<ActivoAlcance> = {}): ActivoAlcance => ({
  codigo, nombre: `Sede ${codigo}`, municipio: "Apía", grupo: null, componentes: [], concepto: null, soporte: null, ...datos,
});
const deMunicipio = municipioOficial(["Apía", "Balboa", "Belén de Umbría"]);

const ENCABEZADO = ["No.", "Municipio", "Establecimiento", "Sede", "Código DANE sede", "Tipo de equipo", "Cantidad", "Concepto"];
const libro = (...filas: (string | number | null)[][]) => [{ nombre: "Sedes a dotar", filas: [["Anexo 3"], [], ENCABEZADO, ...filas, ["Total", null, null, null, null, null, 999, null]] }];
const lectura: LecturaLibro = {
  hoja: null,
  modo: "completo",
  columnas: { codigo: "Código DANE sede", nombre: "Sede", municipio: "Municipio", grupo: "Establecimiento", concepto: "Concepto", soporte: null },
  componentes: [{ nombre: null, columnaNombre: "Tipo de equipo", columnaCantidad: "Cantidad", porConfirmar: false }],
  filtro: [],
};
const activosDe = (r: ReturnType<typeof alcanceDesdeLibro>) => {
  if ("error" in r) throw new Error(r.error);
  return r.activos;
};

describe("alcance desde un libro", () => {
  const hojas = libro(
    [1, "APIA", "IE Uno", "La Floresta", 166045000011, "Portátil", 9, "Habitable"],
    [2, "BELEN DE UMBRIA", "IE Dos", "Guarne", "266088000022", "Computador de escritorio", "1.600", "Por visitar"],
    [3, "BALBOA", "IE Tres", "Cocohondo", 166075000033, "Portátil", 0, "Habitable"],
  );

  it("lee los códigos como texto, los municipios con su nombre oficial y no cuenta el total", () => {
    const activos = activosDe(alcanceDesdeLibro(hojas, lectura, [], deMunicipio));
    expect(activos.map((a) => [a.codigo, a.municipio, a.concepto])).toEqual([
      ["166045000011", "Apía", "Habitable"],
      ["266088000022", "Belén de Umbría", "Por visitar"],
      ["166075000033", "Balboa", "Habitable"],
    ]);
    // Mil seiscientos con punto de miles, y la sede en cero no recibe equipos.
    expect(totalesPorComponente(activos)).toEqual([
      { nombre: "Computador de escritorio", activos: 1, cantidad: 1600, sinCantidad: 0, porConfirmar: 0 },
      { nombre: "Portátil", activos: 1, cantidad: 9, sinCantidad: 0, porConfirmar: 0 },
    ]);
  });

  it("completo saca lo que no está y agregar lo conserva", () => {
    const actual = [sede("999", { municipio: "Balboa" })];
    expect(activosDe(alcanceDesdeLibro(hojas, lectura, actual, deMunicipio))).toHaveLength(3);
    expect(activosDe(alcanceDesdeLibro(hojas, { ...lectura, modo: "agregar" }, actual, deMunicipio))).toHaveLength(4);
  });

  it("actualizar pone el concepto nuevo, conserva los componentes y avisa lo que no cruzó", () => {
    const portatil = { nombre: "Portátil", cantidad: 4 };
    const actual = [sede("166045000011", { nombre: "La Floresta", concepto: "Por visitar", componentes: [portatil] }), sede("555")];
    const r = alcanceDesdeLibro(hojas, { ...lectura, modo: "actualizar", columnas: { ...lectura.columnas, grupo: null }, componentes: [] }, actual, deMunicipio);
    if ("error" in r) throw new Error(r.error);
    expect(compararAlcances(actual, r.activos).cambian.map((c) => c.campos)).toEqual([[{ campo: "Concepto", antes: "Por visitar", despues: "Habitable" }]]);
    expect(r.activos.find((a) => a.codigo === "166045000011")?.componentes).toEqual([portatil]);
    expect(r.avisos.join(" ")).toMatch(/2 sedes del libro no están en el alcance.*1 sedes del alcance no están en el libro/);
  });

  it("junta los componentes de una sede que ocupa varias filas", () => {
    const dos = libro([1, "Apía", "IE", "Uno", "1", "Portátil", 2, null], [2, "Apía", "IE", "Uno", "1", "Mueble", 1, null]);
    expect(activosDe(alcanceDesdeLibro(dos, lectura, [], deMunicipio))[0].componentes.map((c) => c.nombre)).toEqual(["Portátil", "Mueble"]);
  });

  it("no adivina: cantidad que no es número, componente repetido, código de la institución y filtro ajeno son errores", () => {
    const probar = (h: ReturnType<typeof libro>, l = lectura) => alcanceDesdeLibro(h, l, [], deMunicipio);
    expect(probar(libro([1, "Apía", "IE", "Uno", "1", "Portátil", "varios", null]))).toHaveProperty("error", expect.stringContaining("no es una cantidad"));
    expect(probar(libro([1, "Apía", "IE", "Uno", "1", "Portátil", 1, null], [2, "Apía", "IE", "Uno", "1", "Portátil", 1, null]))).toHaveProperty("error", expect.stringContaining("dos veces"));
    expect(probar(libro([1, "Apía", "IE", "Uno", "1", "Portátil", 1, null], [2, "Apía", "IE", "Dos", "1", "Portátil", 1, null]))).toHaveProperty("error", expect.stringContaining("institución"));
    expect(probar(hojas, { ...lectura, filtro: [{ columna: "Concepto", valores: ["Verde"] }] })).toHaveProperty("error");
    expect(probar(hojas, { ...lectura, columnas: { ...lectura.columnas, municipio: null } })).toHaveProperty("error");
  });
});

describe("cambio puntual", () => {
  const actual = [sede("1", { municipio: "Balboa" }), sede("2", { componentes: [{ nombre: "Portátil", cantidad: 6 }] })];
  const ficha = ["Apía", "Balboa"];
  const nada = { sacarMunicipios: [], sacarCodigos: [], sacarComponentes: [], ponerCantidades: [] };

  it("saca un municipio aunque lo escriban sin tilde ni mayúsculas, y corrige cantidades", () => {
    const r = editarAlcance(actual, { ...nada, sacarMunicipios: ["balboa"], ponerCantidades: [{ codigo: "2", componente: "portatil", cantidad: 5, porConfirmar: true }] }, ficha);
    expect(r).toEqual([{ ...actual[1], componentes: [{ nombre: "Portátil", cantidad: 5, porConfirmar: true }] }]);
    // Lo anterior no se toca: la diferencia se calcula contra eso.
    expect(actual[1].componentes[0].cantidad).toBe(6);
  });

  it("un código o un municipio que no está es un error", () => {
    expect(editarAlcance(actual, { ...nada, sacarCodigos: ["7"] }, ficha)).toHaveProperty("error");
    expect(editarAlcance(actual, { ...nada, sacarMunicipios: ["Pereira"] }, ficha)).toHaveProperty("error");
    // En la ficha y sin sedes: solo cambia la ficha.
    expect(editarAlcance([actual[1]], { ...nada, sacarMunicipios: ["Balboa"] }, ficha)).toEqual([actual[1]]);
  });
});

it("aplicar la diferencia da el alcance propuesto", () => {
  const antes = [sede("1"), sede("2"), sede("3", { concepto: "Por visitar" })];
  const despues = [sede("2"), sede("3", { concepto: "Habitable" }), sede("4")];
  const d = { ...compararAlcances(antes, despues), municipios: { antes: ["Apía", "Balboa"], despues: ["Apía"] } };
  expect(aplicarDiferencia(antes, d)).toEqual(despues);
  expect(resumenDiferencia(d)).toBe("Sedes o activos: 1 entra, 1 sale, 1 cambia. Municipios: de 2 a 1, sale Balboa.");
});
