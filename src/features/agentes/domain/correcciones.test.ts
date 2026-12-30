import { describe, expect, it } from "vitest";
import type { FuenteCifra } from "@/db/schema";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { corregirCifras, type VerificarCita } from "./correcciones";

const delEquipo: FuenteCifra = { origen: "equipo", referencia: "Paula", fecha: "2026-12-10" };
const presupuesto = {
  ...presupuestoCompleto,
  componentes: [
    {
      id: "c1",
      nombre: "Dotación",
      partidas: [
        partida({ id: "p1", concepto: "Portátil", valorUnitario: 2_000_000 }),
        partida({ id: "p2", concepto: "Tableta", valorUnitario: 900_000, fuentePrecio: delEquipo }),
        partida({ id: "p3", concepto: "Silla", valorUnitario: null, fuentePrecio: null }),
      ],
    },
  ],
};

const cita = { documento: "Cotización.pdf", fragmento: "Portátil 2.300.000" };
const verificar: VerificarCita = (c, numeros) =>
  c.fragmento?.includes("2.300.000") && numeros.includes(2_300_000)
    ? { cita: { documentoId: "d", versionId: "v", documento: c.documento, pagina: 3, fragmento: c.fragmento ?? "" } }
    : { error: "La cita no trae el número." };
const opciones = { autor: "u1", fecha: "2026-12-18", verificar };

describe("corregirCifras", () => {
  it("con una cita verificada la cifra queda del expediente, con su valor y su fuente de antes", () => {
    const { anotadas, rechazadas } = corregirCifras(presupuesto, [{ clave: "precio:p1", valor: 2_300_000, cita, motivo: "La cotización trae otro precio." }], opciones);
    expect(rechazadas).toEqual([]);
    expect(anotadas).toEqual([
      {
        donde: { campo: "partida_precio", partidaId: "p1", valor: 2_300_000 },
        etiqueta: "precio de Portátil, en Dotación",
        antes: presupuesto.componentes[0].partidas[0].fuentePrecio,
        valorAntes: 2_000_000,
        fuente: { origen: "expediente", referencia: "Cotización.pdf, pág. 3: «Portátil 2.300.000»", fecha: "2026-12-18" },
      },
    ]);
  });

  it("lo que dijo el equipo queda como del equipo y puede cambiar lo que el equipo escribió", () => {
    const { anotadas } = corregirCifras(presupuesto, [{ clave: "precio:p2", valor: 950_000, dichoPorEquipo: true, motivo: "Paula dio el precio nuevo." }], opciones);
    expect(anotadas[0]).toMatchObject({ valorAntes: 900_000, antes: delEquipo, fuente: { origen: "equipo", referencia: "Lo dijo el equipo en el chat. Paula dio el precio nuevo." } });
  });

  it("no cambia sin fuente, no pisa lo del equipo con un documento y no repite el valor", () => {
    const { anotadas, rechazadas } = corregirCifras(
      presupuesto,
      [
        { clave: "precio:p1", valor: 2_100_000, motivo: "Me parece más barato." },
        { clave: "precio:p2", valor: 2_300_000, cita: { ...cita, fragmento: "Tableta 2.300.000" }, motivo: "Otra cotización." },
        { clave: "precio:p1", valor: 2_000_000, dichoPorEquipo: true, motivo: "El mismo de siempre." },
        { clave: "precio:p1", valor: 2_100_000, cita: { ...cita, fragmento: "Otro texto" }, motivo: "Sin el número." },
        { clave: "precio:p9", valor: 1, dichoPorEquipo: true, motivo: "No existe en el presupuesto." },
      ],
      opciones,
    );
    expect(anotadas).toEqual([]);
    expect(rechazadas).toHaveLength(5);
    expect(rechazadas[0]).toContain("falta la fuente");
    expect(rechazadas[1]).toContain("la escribió el equipo");
    expect(rechazadas[2]).toContain("ya está en ese valor");
    expect(rechazadas[3]).toContain("no trae el número");
  });

  it("sin autor, dichoPorEquipo no cuenta", () => {
    const { rechazadas } = corregirCifras(presupuesto, [{ clave: "precio:p1", valor: 2_100_000, dichoPorEquipo: true, motivo: "Lo dijo alguien." }], { ...opciones, autor: null });
    expect(rechazadas[0]).toContain("falta la fuente");
  });

  it("un vacío que se llena con una cita no tiene valor de antes: deshacer lo deja vacío", () => {
    const { anotadas } = corregirCifras(presupuesto, [{ clave: "precio:p3", valor: 2_300_000, cita, motivo: "La cotización lo trae." }], opciones);
    expect(anotadas[0]).not.toHaveProperty("valorAntes");
  });

  it("un porcentaje se cita como está escrito en el documento", () => {
    const numeros: number[][] = [];
    corregirCifras(presupuesto, [{ clave: "administracion:gerencia", valor: 0.12, cita, motivo: "La propuesta trae el 12 %." }], {
      ...opciones,
      verificar: (_c, n) => (numeros.push(n), { error: "no" }),
    });
    expect(numeros).toEqual([[0.12, 12]]);
  });
});
