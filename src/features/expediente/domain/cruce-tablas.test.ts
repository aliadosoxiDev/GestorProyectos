import { describe, expect, it } from "vitest";
import { cruzarTablas } from "./cruce-tablas";
import type { TablaEnCeldas } from "./tablas";

const tabla = (columnas: string[], ...filas: string[][]): TablaEnCeldas => ({ pagina: null, titulo: "", columnas, filas });
const donacion = tabla(
  ["Municipio", "Institución", "Sede", "Piezas"],
  ["Apía", "Santo Tomás", "Principal", "360"],
  ["Quinchía", "Sausaguá", "Agua Salada", "18"],
  ["Quinchía", "Sausaguá", "Risaraldita", "26"],
  ["Mistrató", "Instituto Mistrató", "Todas", "540"],
  ["TOTAL", "", "", "944"],
);
const seguimiento = tabla(
  ["MUNICIPIO", "INSTITUCION", "SEDE", "Estado"],
  ["APIA", "IE SANTO TOMAS", "SE SANTO TOMAS - SEDE PRINCIPAL", "Verde"],
  ["APIA", "IE JORDANIA", "SE JORDANIA - SEDE PRINCIPAL", "Verde"],
  ["QUINCHIA", "IE SAUSAGUA", "SE AGUASALADA", "Por validar"],
  ["MISTRATO", "IE INSTITUTO MISTRATO", "SE BELLAVISTA", "Verde"],
  ["MISTRATO", "IE INSTITUTO MISTRATO", "SE EL TERRERO", "Amarillo"],
);
const pedido = {
  columnasA: ["Municipio", "Institución", "Sede"], columnasB: ["MUNICIPIO", "INSTITUCION", "SEDE"],
  mostrarDeB: ["Estado"], sumarDeA: ["Piezas"],
};

describe("cruzarTablas", () => {
  it("empareja aunque los nombres se escriban distinto, y suma por el valor de B", () => {
    const r = cruzarTablas([donacion], [seguimiento], pedido);
    expect(r).toMatchObject({
      filasA: 4,
      cruzan: {
        filas: 2, sumas: { Piezas: 378 },
        porValor: [{ valor: "Verde", filas: 1, sumas: { Piezas: 360 } }, { valor: "Por validar", filas: 1, sumas: { Piezas: 18 } }],
      },
    });
  });

  it("nombra todas las que no aparecen, con las sedes de la misma institución", () => {
    const r = cruzarTablas([donacion], [seguimiento], pedido);
    expect(r).toMatchObject({
      sinCoincidencia: {
        filas: 2, sumas: { Piezas: 566 },
        lista: [
          { a: "Quinchía, Sausaguá, Risaraldita", parecidas: { cuantas: 1 } },
          { a: "Mistrató, Instituto Mistrató, Todas", parecidas: { cuantas: 2, filas: [{ datos: { Estado: "Verde" } }, { datos: { Estado: "Amarillo" } }] } },
        ],
      },
    });
  });

  it("nombra las que faltan también con los cuadros al revés", () => {
    const r = cruzarTablas([seguimiento], [donacion], { columnasA: pedido.columnasB, columnasB: pedido.columnasA });
    expect(r).toMatchObject({
      cruzan: { filas: 2 },
      sinCoincidenciaEnA: { filas: 2, lista: ["Quinchía, Sausaguá, Risaraldita", "Mistrató, Instituto Mistrató, Todas"] },
    });
  });

  it("deja como ambigua la que coincide con varias, salvo que una se llame igual", () => {
    const b = tabla(["Sede"], ["San José Obrero"], ["San José del Río"]);
    const a = tabla(["Sede"], ["San José"]);
    const p = { columnasA: ["Sede"], columnasB: ["Sede"] };
    expect(cruzarTablas([a], [b], p)).toMatchObject({ cruzan: { filas: 0 }, ambiguas: { filas: 1, lista: [{ candidatas: [{}, {}] }] } });
    expect(cruzarTablas([a], [{ ...b, filas: [...b.filas, ["SE SAN JOSE"]] }], p)).toMatchObject({ cruzan: { filas: 1 }, ambiguas: { filas: 0 } });
  });

  it("no empareja dos filas de nombre parecido con la misma: una es la pareja y la otra queda ambigua", () => {
    const a = tabla(["Sede", "Matrícula"], ["SE SANTA ELENA - SEDE PRINCIPAL", "137"], ["SE SANTA ELENA", "29"]);
    const b = tabla(["Sede"], ["Santa Elena principal"]);
    expect(cruzarTablas([a], [b], { columnasA: ["Sede"], columnasB: ["Sede"], sumarDeA: ["Matrícula"] })).toMatchObject({
      cruzan: { filas: 1, sumas: { Matrícula: 137 } },
      ambiguas: { filas: 1, lista: [{ a: "SE SANTA ELENA", tambienCoinciden: ["SE SANTA ELENA - SEDE PRINCIPAL"] }] },
    });
  });

  it("cruza todos los renglones de una misma sede", () => {
    const a = tabla(["Sede", "Piezas"], ["Risaraldita", "10"], ["SE RISARALDITA", "5"]);
    expect(cruzarTablas([a], [tabla(["Sede"], ["Risaraldita principal"])], { columnasA: ["Sede"], columnasB: ["Sede"], sumarDeA: ["Piezas"] }))
      .toMatchObject({ cruzan: { filas: 2, sumas: { Piezas: 15 } }, ambiguas: { filas: 0 } });
  });

  it("dice en qué cuadro falta la columna", () => {
    expect(cruzarTablas([donacion], [seguimiento], { ...pedido, mostrarDeB: ["Color"] })).toMatchObject({ cuadro: "b", columnas: seguimiento.columnas });
    expect(cruzarTablas([donacion], [seguimiento], { ...pedido, columnasB: ["SEDE"] })).toHaveProperty("error");
  });

  it("suma bien columnas con miles colombianos como texto al cruzar dos cuadros", () => {
    const sedes = tabla(
      ["Código DANE", "Sede", "Matrícula"],
      ["215000119438", "San Isidro", "918"],
      ["215000592694", "La Laguna", "1.187"],
      ["215000654658", "El Triunfo", "1.027"],
    );
    const concepto = tabla(
      ["Código DANE", "Concepto"],
      ["215000119438", "Habilitable"],
      ["215000592694", "Habilitable"],
      ["215000654658", "No habilitable"],
    );
    expect(cruzarTablas([sedes], [concepto], {
      columnasA: ["Código DANE"],
      columnasB: ["Código DANE"],
      mostrarDeB: ["Concepto"],
      sumarDeA: ["Matrícula"],
    })).toMatchObject({
      cruzan: {
        filas: 3,
        sumas: { Matrícula: 3132 },
        porValor: [
          { valor: "Habilitable", filas: 2, sumas: { Matrícula: 2105 } },
          { valor: "No habilitable", filas: 1, sumas: { Matrícula: 1027 } },
        ],
      },
    });
  });
});
