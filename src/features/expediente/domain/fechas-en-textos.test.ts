import { expect, it } from "vitest";
import { fechasEscritas } from "./fechas-dichas";
import { fechasSinRespaldo, llenarFechas, type Quedo } from "./fechas-en-textos";

const quedo = (codigo: string, inicio: string, fin: string) => ({ barra: { codigo, actividad: "x" }, inicio: Date.parse(inicio), fin: Date.parse(fin) }) as unknown as Quedo;
const QUEDARON = [quedo("2.4", "2028-02-14", "2028-03-13"), quedo("3.10", "2027-03-14", "2028-01-13")];
const nota = (texto: string) => [{ celda: "A64", texto }];

it("pone la fecha en que quedó cada actividad", () => {
  expect(llenarFechas(nota("INTERVENTORÍA: del {inicio 3.10} al {FIN 3.10}."), QUEDARON)).toEqual({ textos: nota("INTERVENTORÍA: del 14 de marzo de 2027 al 13 de enero de 2028."), sinFecha: [] });
  expect(llenarFechas(nota("{fin 9.9} y {fin 9.9}"), QUEDARON).sinFecha).toEqual(["{fin 9.9}"]);
});

it("lee cada fecha con su año, si lo dice", () => {
  expect(fechasEscritas("Del 14 de marzo al 13 de diciembre de 2027, acta 5 ene 2028 y del 1 al 15 de febrero de 2028").map((f) => f.dia)).toEqual(["03-14", "2027-12-13", "2028-01-05", "2028-02-01", "2028-02-15"]);
});

it("nombra las que no son de una actividad, ni del equipo, ni estaban en la hoja", () => {
  const sin = (texto: string) => fechasSinRespaldo(nota(texto), QUEDARON, new Set(["05-31"]), "Resolución del 2 de abril de 2025");
  expect(sin("del 14 de marzo al 13 de diciembre de 2027")).toEqual(["A64: «13 de dic de 2027»"]);
  expect(sin("del 14 de febrero al 16 de marzo de 2028")).toEqual(["A64: «16 de mar de 2028»"]);
  // El día es de una actividad, pero el año no.
  expect(sin("hasta el 13 de enero de 2027")).toHaveLength(1);
  expect(sin("fiducia del 31 de mayo de 2026, resolución del 2 de abril de 2025, del 14 de febrero al 13 de marzo de 2028, en 14 meses")).toEqual([]);
});
