import { describe, expect, it } from "vitest";
import type { Hoja } from "@/lib/libros";
import { cotejarFilasConFuentes, lineasDeCotejo, type HojaEscrita, type LibroAbierto } from "./cotejar-filas";

const fuente = (documento: string, hoja: string, filas: Hoja["filas"]): LibroAbierto => ({
  documento,
  hojas: () => [{ nombre: hoja, filas }],
});

const quindio = fuente("Dotacion Quindio.xlsx", "Listado", [
  ["Municipio", "Sede", "Código DANE", "Portátiles", "Tabletas", "Pizarras"],
  ["Circasia", "San Juan", "063001057931", 40, 3, 4],
  ["Circasia", "Llano Grande", "063001026226", 17, 40, 4],
  ["Circasia ", "Membrillal", "063001083434", 55, 43, 1],
  ["CIRCASIA", "Palestina", "063001068829", 21, 38, 0],
  ["Circasia", "La Mesa", "063001054580", 47, 22, 4],
  ["Filandia", "El Roble", "063001019494", 55, 34, 0],
  ["Filandia", "Boquía", "063001082226", 30, 3, 4],
  ["Filandia", "San Antonio", "063001074089", 29, 2, 0],
]);

const columnasQuindio: HojaEscrita["columnas"] = [
  { titulo: "Municipio", tipo: "texto" },
  { titulo: "Sede", tipo: "texto" },
  { titulo: "Código DANE", tipo: "texto" },
  { titulo: "Portátiles", tipo: "numero", sumar: true },
  { titulo: "Tabletas", tipo: "numero", sumar: true },
  { titulo: "Pizarras", tipo: "numero", sumar: true },
];

describe("cotejarFilasConFuentes", () => {
  it("detecta una sede saltada dentro de un grupo de municipio (caso Circasia)", () => {
    const escrita: HojaEscrita = {
      nombre: "Circasia",
      columnas: columnasQuindio,
      filas: [
        ["Circasia", "San Juan", "63001057931", "40", "3", "4"],
        ["Circasia", "Llano Grande", "63001026226", "17", "40", "4"],
        ["Circasia", "Membrillal", "63001083434", "55", "43", "1"],
        ["Circasia", "Palestina", "63001068829", "21", "38", "0"],
      ],
    };
    const r = cotejarFilasConFuentes([escrita], [quindio]);
    expect(r.hallazgos).toHaveLength(1);
    expect(r.hallazgos[0]).toMatchObject({ grupo: "Municipio = Circasia", faltantes: ["La Mesa (063001054580)"], diferencias: [] });
    expect(lineasDeCotejo(r.hallazgos)[0]).toContain("La Mesa (063001054580)");
  });

  it("no se queja cuando el grupo está completo", () => {
    const escrita: HojaEscrita = {
      nombre: "Filandia",
      columnas: columnasQuindio,
      filas: [
        ["Filandia", "El Roble", "63001019494", "55", "34", "0"],
        ["Filandia", "Boquía", "63001082226", "30", "3", "4"],
        ["Filandia", "San Antonio", "63001074089", "29", "2", "0"],
      ],
    };
    expect(cotejarFilasConFuentes([escrita], [quindio]).hallazgos).toEqual([]);
  });

  it("detecta una cantidad copiada distinta en la misma fila y columna", () => {
    const escrita: HojaEscrita = {
      nombre: "Filandia",
      columnas: columnasQuindio,
      filas: [
        ["Filandia", "El Roble", "63001019494", "55", "34", "0"],
        ["Filandia", "Boquía", "63001082226", "31", "3", "4"],
        ["Filandia", "San Antonio", "63001074089", "29", "2", "0"],
      ],
    };
    const r = cotejarFilasConFuentes([escrita], [quindio]);
    expect(r.hallazgos[0].diferencias).toEqual(['Boquía (063001082226), columna "Portátiles" (31 en vez de 30)']);
  });

  it("detecta una fila faltante al copiar la tabla completa", () => {
    const todas: HojaEscrita = {
      nombre: "Listado",
      columnas: columnasQuindio,
      filas: [
        ["Circasia", "San Juan", "63001057931", "40", "3", "4"],
        ["Circasia", "Llano Grande", "63001026226", "17", "40", "4"],
        ["Circasia", "Membrillal", "63001083434", "55", "43", "1"],
        ["Circasia", "Palestina", "63001068829", "21", "38", "0"],
        ["Circasia", "La Mesa", "63001054580", "47", "22", "4"],
        ["Filandia", "El Roble", "63001019494", "55", "34", "0"],
        ["Filandia", "Boquía", "63001082226", "30", "3", "4"],
      ],
    };
    const r = cotejarFilasConFuentes([todas], [quindio]);
    expect(r.hallazgos[0]).toMatchObject({ grupo: undefined, faltantes: ["San Antonio (063001074089)"] });
  });

  it("no señala como faltantes las filas descartadas por un filtro explícito en dos columnas", () => {
    const matriz = fuente("Matriz.xlsx", "SEDES", [
      ["Municipio", "Sede", "Concepto", "Matrícula"],
      ["Tunja", "San Antonio", "Habilitable", 200],
      ["Tunja", "El Pino", "Habilitable", 150],
      ["Tunja", "La Palma", "Habilitable", 180],
      ["Tunja", "El Cerro", "Uso restringido", 90],
      ["Duitama", "San Antonio", "Habilitable", 300],
    ]);
    const habilitablesTunja: HojaEscrita = {
      nombre: "Tunja",
      columnas: [
        { titulo: "Municipio", tipo: "texto" },
        { titulo: "Sede", tipo: "texto" },
        { titulo: "Matrícula", tipo: "numero" },
      ],
      // Incluso con "San Antonio" repetido en Duitama, desempata por Municipio y no señala "El Cerro" (Uso restringido).
      filas: [
        ["Tunja", "San Antonio", "200"],
        ["Tunja", "El Pino", "150"],
        ["Tunja", "La Palma", "180"],
      ],
    };
    expect(cotejarFilasConFuentes([habilitablesTunja], [matriz]).hallazgos).toEqual([]);
    // Pero si le falta 1 de las habilitables de Tunja, sí la atrapa.
    const faltaUna = { ...habilitablesTunja, filas: habilitablesTunja.filas.slice(0, 2) };
    expect(cotejarFilasConFuentes([faltaUna], [matriz]).hallazgos[0]?.faltantes).toEqual(["La Palma"]);
  });

  describe("filas que no faltan porque la hoja las separa", () => {
    const COLS: HojaEscrita["columnas"] = [{ titulo: "Código", tipo: "texto" }, { titulo: "Predio", tipo: "texto" }, { titulo: "Hectáreas", tipo: "numero" }];
    const predios = Array.from({ length: 12 }, (_, i) => [`7300${100 + i}`, `Predio ${"ABCDEFGHIJKL"[i]}`, 12 + i * 7] as const);
    const catastro = fuente("Catastro.xlsx", "Predios", [["Código", "Predio", "Hectáreas"], ...predios.map((p) => [...p])]);
    const hoja = (nombre: string, cuales: readonly (readonly [string, string, number])[], titulo?: string): HojaEscrita => ({
      nombre, titulo, columnas: COLS, filas: cuales.map(([c, n, v]) => [c, n, String(v)]),
    });
    const faltantes = (hojas: HojaEscrita[], fuentes = [catastro]) => cotejarFilasConFuentes(hojas, fuentes).hallazgos.flatMap((h) => [h.hoja, ...h.faltantes]);

    it("una conciliación con las que coinciden y las que no, en hojas distintas", () => {
      const coinciden = hoja("Coinciden", predios.slice(0, 10));
      expect(faltantes([coinciden, hoja("Solo en catastro", predios.slice(10))])).toEqual([]);
      // Si la hoja aparte solo trae una, la otra sí falta.
      expect(faltantes([coinciden, hoja("Solo en catastro", predios.slice(10, 11))])).toEqual(["Coinciden", "Predio L (7300111)"]);
    });

    it("el listado completo en otra hoja no excusa a la que perdió una fila", () => {
      expect(faltantes([hoja("Visitas", predios.slice(0, 11)), hoja("Todos", predios)])).toEqual(["Visitas", "Predio L (7300111)"]);
    });

    it("la hoja de las que difieren no excusa a la del cruce completo", () => {
      expect(faltantes([hoja("Cruce completo", predios.slice(1)), hoja("Difieren", predios.slice(0, 3))])).toEqual(["Cruce completo", "Predio A (7300100)"]);
    });

    it("el renglón del IVA o del total de una cotización no es un ítem", () => {
      const cotizacion = fuente("Cotización.xlsx", "Oferta", [["Descripción", "Cant.", "Valor"], ["Estufa", 2, 900], ["Nevera", 1, 1500], ["Licuadora", 3, 300], ["Más IVA del 19 %", null, 513], ["+ IVA", null, 513], ["El total incluye transporte", null, 3213]]);
      const copia: HojaEscrita = { nombre: "Oferta", columnas: [{ titulo: "Descripción", tipo: "texto" }, { titulo: "Valor", tipo: "pesos" }], filas: [["Estufa", "900"], ["Nevera", "1500"], ["Licuadora", "300"]] };
      expect(faltantes([copia], [cotizacion])).toEqual([]);
      expect(faltantes([{ ...copia, filas: copia.filas.slice(0, 2) }], [cotizacion])).toEqual(["Oferta", "Licuadora"]);
    });

    it("un nombre repetido en la fuente no se da por separado", () => {
      const repetido = fuente("Predios.xlsx", "Predios", [["Vereda", "Predio", "Hectáreas"], ["El Bosque", "La Mesa", 10], ["El Bosque", "El Pino", 20], ["El Bosque", "La Ceja", 30], ["San Juan", "La Mesa", 40], ["San Juan", "El Cedro", 50], ["San Juan", "La Loma", 60]]);
      const porVereda = (nombre: string, filas: string[][]): HojaEscrita => ({ nombre, columnas: [{ titulo: "Vereda", tipo: "texto" }, { titulo: "Predio", tipo: "texto" }, { titulo: "Hectáreas", tipo: "numero" }], filas });
      const r = faltantes([
        porVereda("El Bosque", [["El Bosque", "El Pino", "20"], ["El Bosque", "La Ceja", "30"]]),
        porVereda("San Juan", [["San Juan", "La Mesa", "40"], ["San Juan", "El Cedro", "50"], ["San Juan", "La Loma", "60"]]),
      ], [repetido]);
      expect(r).toEqual(["El Bosque", "La Mesa"]);
    });

    it("un tope dicho en el título explica las que quedan por fuera, y solo esas", () => {
      // Hectáreas: 12, 19, 26, 33...
      expect(faltantes([hoja("Grandes", predios.slice(2), "Predios de más de 20 hectáreas")])).toEqual([]);
      expect(faltantes([hoja("Grandes", predios.slice(2))])).toEqual(["Grandes", "Predio A (7300100)", "Predio B (7300101)"]);
      expect(faltantes([hoja("Grandes", predios.slice(3), "Predios de más de 20 hectáreas")])).toEqual(["Grandes", "Predio C (7300102)"]);
    });

    it("con dos listados de lo mismo, compara con el que se copió", () => {
      const visitas = fuente("Visitas.xlsx", "Visitas", [["Código", "Predio", "Fecha"], ...predios.slice(0, 11).map(([c, n]) => [c, n, "marzo"])]);
      const copia: HojaEscrita = { nombre: "Visitas", columnas: [COLS[0], COLS[1], { titulo: "Fecha", tipo: "texto" }], filas: predios.slice(0, 11).map(([c, n]) => [c, n, "marzo"]) };
      for (const orden of [[catastro, visitas], [visitas, catastro]]) expect(faltantes([copia], orden)).toEqual([]);
      // Un cruce que trae las hectáreas del catastro y perdió un predio sí se avisa.
      for (const orden of [[catastro, visitas], [visitas, catastro]]) expect(faltantes([{ ...hoja("Cruce", predios.slice(0, 11)) }], orden)).toEqual(["Cruce", "Predio L (7300111)"]);
    });
  });

  it("ignora la columna Unidad al agrupar capítulos de un presupuesto y descarta encabezados y pies", () => {
    const pres = fuente("Presupuesto.xlsx", "PRESUPUESTO", [
      ["ÍTEM", "DESCRIPCIÓN", "UNIDAD", "CANTIDAD", "VALOR TOTAL"],
      ["1", "EQUIPOS", null, null, null],
      ["1.1", "Portátil", "und", 100, 300000000],
      ["1.2", "Tableta", "und", 50, 45000000],
      ["1.3", "Proyector", "und", 20, 80000000],
      [null, "Subtotal equipos", null, null, 425000000],
      ["2", "OBRA", null, null, null],
      ["2.1", "Salida eléctrica", "und", 10, 1500000],
      ["2.2", "Pintura", "m2", 500, 9500000],
      ["2.3", "Puerta", "und", 4, 8000000],
      ["2.4", "Reja", "m2", 40, 10000000],
      [null, "IVA 19%", null, null, 80750000],
    ]);
    const cap1: HojaEscrita = {
      nombre: "Equipos",
      columnas: [
        { titulo: "Ítem", tipo: "texto" },
        { titulo: "Descripción", tipo: "texto" },
        { titulo: "Cantidad", tipo: "numero" },
      ],
      filas: [["1.1", "Portátil", "100"], ["1.2", "Tableta", "50"], ["1.3", "Proyector", "20"]],
    };
    expect(cotejarFilasConFuentes([cap1], [pres]).hallazgos).toEqual([]);
  });

  it("no marca una columna recalculada entera ni una muestra pequeña de varios grupos", () => {
    const muestra: HojaEscrita = {
      nombre: "Muestra",
      columnas: columnasQuindio,
      filas: [
        ["Circasia", "San Juan", "63001057931", "80", "6", "8"],
        ["Filandia", "El Roble", "63001019494", "110", "68", "0"],
      ],
    };
    expect(cotejarFilasConFuentes([muestra], [quindio]).hallazgos).toEqual([]);
  });

  it("informa en sinRevisar cuando un libro supera el límite de celdas o tamaño", () => {
    const escrita: HojaEscrita = {
      nombre: "Filandia",
      columnas: columnasQuindio,
      filas: [
        ["Filandia", "El Roble", "63001019494", "55", "34", "0"],
        ["Filandia", "Boquía", "63001082226", "30", "3", "4"],
      ],
    };
    const rCeldas = cotejarFilasConFuentes([escrita], [quindio], { maxCeldas: 10 });
    expect(rCeldas.sinRevisar).toEqual(["Dotacion Quindio.xlsx"]);
    const grande: LibroAbierto = { documento: "Grande.xlsx", hojas: () => [], omitidoPorTamano: true };
    expect(cotejarFilasConFuentes([escrita], [grande]).sinRevisar).toEqual(["Grande.xlsx"]);
  });
});

describe("cifras de una fila que su hoja no trae", () => {
  // Una hoja por corte, con las columnas en otro orden. La vereda El Salado ya no está en el último.
  const veredas = ["Agua Clara", "El Salado", "La Palma", "Morelia", "San Roque", "Tres Puertas"];
  const corte = (usuarios: (number | null)[], alReves = false) =>
    veredas.flatMap((v, i) => (usuarios[i] === null ? [] : [alReves ? [usuarios[i], v] : [v, usuarios[i]]]));
  const libro: LibroAbierto = {
    documento: "Usuarios del acueducto.xlsx",
    hojas: () => [
      { nombre: "Marzo", filas: [["Vereda", "Usuarios"], ...corte([40, 31, 58, 22, 97, 64])] },
      { nombre: "Junio", filas: [["Usuarios", "Vereda"], ...corte([43, 29, 61, 25, 97, 70], true)] },
      { nombre: "Septiembre", filas: [["Vereda", "Usuarios"], ...corte([45, null, 66, 27, 101, 72])] },
    ],
  };
  const escrita = (salado: string, titulos = ["Usuarios marzo", "Usuarios junio", "Usuarios septiembre"]): HojaEscrita => ({
    nombre: "Usuarios por vereda",
    columnas: [{ titulo: "Vereda", tipo: "texto" }, ...titulos.map((titulo) => ({ titulo, tipo: "numero" as const }))],
    filas: [["Agua Clara", "40", "43", "45"], ["El Salado", "31", "29", salado], ["La Palma", "58", "61", "66"], ["Morelia", "22", "25", "27"], ["San Roque", "97", "97", "101"], ["Tres Puertas", "64", "70", "72"]],
  });
  const lineas = (h: HojaEscrita, fuentes: LibroAbierto[] = [libro]) => lineasDeCotejo(cotejarFilasConFuentes([h], fuentes).hallazgos);

  it("señala la cifra repetida del corte anterior, se llame como se llame la columna", () => {
    for (const titulos of [undefined, ["Primer corte", "Segundo corte", "Tercer corte"]]) {
      const [linea, ...mas] = lineas(escrita("29", titulos));
      expect(mas).toEqual([]);
      expect(linea).toContain("no está en Usuarios del acueducto.xlsx (Septiembre), que no trae esa fila: El Salado, columna");
      expect(linea).toContain("(29)");
    }
  });

  it("no dice nada si la celda queda vacía o en cero", () => {
    expect(lineas(escrita(""))).toEqual([]);
    expect(lineas(escrita("0"))).toEqual([]);
  });

  it("señala una cifra cambiada cuando el título nombra la hoja", () => {
    const h = escrita("");
    const filas = h.filas.map((f) => (f[0] === "San Roque" ? ["San Roque", "97", "97", "110"] : f));
    expect(lineas({ ...h, filas })).toEqual([expect.stringContaining('San Roque, columna "Usuarios septiembre" (110 en vez de 101)')]);
  });

  it("deja pasar la fila que dio el equipo y el listado partido en dos hojas", () => {
    const h = escrita("");
    expect(lineas({ ...h, filas: [...h.filas, ["Vereda Nueva", "", "", "18"]] })).toEqual([]);
    const partido: LibroAbierto = {
      documento: "Sedes.xlsx",
      hojas: () => [
        { nombre: "Urbanas", filas: [["Sede", "Aulas"], ["Alfa", 4], ["Beta", 7], ["Gama", 9], ["Delta", 12], ["Épsilon", 15]] },
        { nombre: "Rurales", filas: [["Sede", "Aulas"], ["Zeta", 3], ["Eta", 2]] },
      ],
    };
    const todas: HojaEscrita = { nombre: "Sedes", columnas: [{ titulo: "Sede", tipo: "texto" }, { titulo: "Aulas", tipo: "numero" }], filas: [["Alfa", "4"], ["Beta", "7"], ["Gama", "9"], ["Delta", "12"], ["Épsilon", "15"], ["Zeta", "3"]] };
    expect(lineas(todas, [partido])).toEqual([]);
  });
});
