import { describe, expect, it } from "vitest";
import type { NumeralCertificado } from "@/db/schema";
import type { TablaAnexo } from "./anexo";
import { fijasSinPoner, notaDeRestricciones, ponerTablasFijas, sedesConRestriccion, tablasDeMas, tablasFijas, textoFijas } from "./tablas-fijas";

const anexo: TablaAnexo = {
  titulo: "Anexo A",
  columnas: ["Municipio", "Institución educativa", "Código DANE institución", "Código DANE sede", "Sede", "Zona", "Estado documental", "Habitabilidad", "Matrícula"],
  filas: [
    ["Apía", "IE LA FLORESTA", "266045000061", "266045000061", "SE GUARNE", "RURAL", "Localizado", "No habitable (Rojo)", 1200],
    ["Apía", "IE LA FLORESTA", "266045000061", "266045000062", "SE LA MARÍA", "URBANA", "No localizado", null, 30],
    ["Mistrató", "IE PUREMBARA", "266456000700", "266572000907", "SE BEKE", "RURAL", "Pendiente de validar", "Por validar", 5],
    ["Mistrató", "IE PUREMBARA", "266456000700", "266456000754", "SE CURRUMAY", "RURAL", "Localizado", "Uso restringido (Amarillo)", 6],
    ["Mistrató", "IE PUREMBARA", "266456000700", "266456000755", "SE GETE", "RURAL", "Localizado", "Habitable (Verde)", 7],
  ],
  avisos: [],
};
const numeral = (titulo: string, n: Partial<NumeralCertificado> = {}): NumeralCertificado => ({ titulo, parrafos: ["Texto."], tabla: null, notas: [], vinetas: [], ...n });

describe("tablas fijas de afectación", () => {
  const [ambito, diagnostico] = tablasFijas("afectacion", anexo);

  it("da el código DANE del municipio aunque una sede traiga el del vecino", () => {
    expect(ambito.tabla.filas).toEqual([
      ["Apía", "66045", "2", "1.230", "[Sí]"],
      ["Mistrató", "66456", "3", "18", "[Sí]"],
      ["Total", "", "5", "1.248", ""],
    ]);
  });

  it("cuenta los estados y la habitabilidad por municipio sin columnas de más", () => {
    expect(diagnostico.tabla.columnas).toEqual(["Municipio", "Sedes", "Con soporte", "Por validar", "Sin soporte individual", "No habitable", "Uso restringido", "Habitable"]);
    expect(diagnostico.tabla.filas.at(-1)).toEqual(["Total", "5", "3", "1", "1", "1", "1", "1"]);
  });
});

it("arma los establecimientos y la planta de la secretaría", () => {
  const [existencia, planta] = tablasFijas("sectorial", anexo);
  expect(existencia.tabla.filas).toEqual([
    ["Apía", "IE LA FLORESTA", "266045000061", "2", "1", "1", "1.230"],
    ["Mistrató", "IE PUREMBARA", "266456000700", "3", "0", "3", "18"],
    ["Total", "", "", "5", "1", "4", "1.248"],
  ]);
  expect(planta.tabla.filas[0]).toEqual(["Apía", "IE LA FLORESTA", "[ ]", "[ ]"]);
});

it("deja por llenar el instrumento de ordenamiento de cada municipio", () => {
  expect(tablasFijas("planeacion", anexo)[0].tabla.filas).toEqual([
    ["Apía", "[POT, PBOT o EOT]", "[Acuerdo No. ___ de ___]", "2"],
    ["Mistrató", "[POT, PBOT o EOT]", "[Acuerdo No. ___ de ___]", "3"],
  ]);
});

it("no arma nada si faltan las columnas o el tipo no lleva tablas fijas", () => {
  expect(tablasFijas("afectacion", { ...anexo, columnas: ["Activo"], filas: [["Puente"]] })).toEqual([]);
  expect(tablasFijas("alcalde", anexo)).toEqual([]);
  expect(textoFijas([], null)).toBe("");
});

it("pone la tabla en su numeral en lugar de la del modelo y señala las que sobran", () => {
  const fijas = tablasFijas("afectacion", anexo);
  const mala = { columnas: ["Municipio", "Sedes"], filas: [["Apía", "99"]] };
  const numerales = ponerTablasFijas([numeral("PRIMERO. Ámbito territorial.", { tablaDeDatos: "Anexo A" }), numeral("4. Diagnóstico de los daños", { tabla: mala }), numeral("4.1 Habitabilidad", { tabla: mala })], fijas);
  expect(numerales[0]).toMatchObject({ tabla: fijas[0].tabla, tablaDeDatos: null });
  expect(numerales[1].tabla).toBe(fijas[1].tabla);
  expect(tablasDeMas(numerales, fijas)).toEqual([expect.stringContaining("4.1 Habitabilidad")]);
});

describe("tabla fija con el título cambiado", () => {
  const fijas = tablasFijas("planeacion", anexo);
  const esperados = ["Riesgo no mitigable", "Uso del suelo", "Concordancia con los planes de desarrollo"];
  const titulos = (...t: string[]) => t.map((x) => numeral(x));

  it("va por el orden de los numerales y recupera su título", () => {
    const lista = ponerTablasFijas(titulos("1. Riesgo no mitigable", "2. Ordenamiento territorial", "3. Concordancia"), fijas, esperados);
    expect(lista[1]).toMatchObject({ titulo: "2. Uso del suelo", tabla: fijas[0].tabla });
    expect(fijasSinPoner(lista, fijas)).toEqual([]);
  });

  it("no adivina si faltan numerales o el lugar es de otro, y lo dice", () => {
    for (const t of [titulos("1. Riesgo no mitigable", "2. Ordenamiento"), titulos("1. Suelo", "2. Riesgo no mitigable", "3. Concordancia")]) {
      const lista = ponerTablasFijas(t, fijas, esperados);
      expect(lista).toEqual(t);
      expect(fijasSinPoner(lista, fijas)).toEqual([expect.stringContaining("Uso del suelo")]);
    }
  });
});

it("lista las sedes con restricción del municipio", () => {
  expect(notaDeRestricciones(sedesConRestriccion(anexo, "MISTRATO")!)).toBe(
    "Sedes con restricción después del sismo, según el anexo. No habitable: ninguna. Uso restringido (1): SE CURRUMAY (IE PUREMBARA, 266456000754).",
  );
  expect(sedesConRestriccion({ ...anexo, columnas: anexo.columnas.map((c) => (c === "Habitabilidad" ? "Otra" : c)) }, "")).toBeNull();
});
