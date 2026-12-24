import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import type { Presupuesto } from "@/db/schema";
import { presupuestoCompleto } from "../../../../test/fixtures/presupuesto";
import { EVENTOS_CONTINGENTE, FAMILIAS_CONTINGENTE, resultadoContingente } from "../domain/riesgos";
import { libroRiesgos } from "./excel-riesgos";

const plantilla = async () => new Uint8Array(await readFile(path.join(process.cwd(), "test/archivos/anexo-7-matriz-riesgos-oxi-r.xlsx")));
const hojaDe = (bytes: Uint8Array) => XLSX.read(bytes, { cellFormula: true }).Sheets["Matriz contingente"];

const presupuesto: Presupuesto = {
  ...presupuestoCompleto,
  riesgos: {
    eventos: EVENTOS_CONTINGENTE.map(({ id }) =>
      id === "trm"
        ? { id, tratamiento: "contingente", probabilidad: 2, impacto: 3, razon: "Equipos importados & dólar." }
        : id === "evento_subito"
          ? { id, tratamiento: "cubierto", probabilidad: null, impacto: null, razon: "Lo cubre la póliza." }
          : { id, tratamiento: "no_aplica", probabilidad: null, impacto: null, razon: "" },
    ),
    costos: [{ familia: "vigencia", sumandos: [{ base: "partida:p1", cantidad: 0.05, supuesto: "La TRM sube" }] }],
  },
};
const proyecto = { nombre: "Dotación de mobiliario escolar", municipios: ["Apía", "Balboa"], opcion: "fiducia" as const, lineaInversion: "educacion" as const };

describe("libroRiesgos", () => {
  it("las filas de cada evento y de cada familia son las del Anexo 7", async () => {
    const hoja = hojaDe(await plantilla());
    for (const { familia, fila } of EVENTOS_CONTINGENTE) expect(hoja[`B${fila}`].v).toBe(FAMILIAS_CONTINGENTE[familia].nombre);
    for (const { nombre, fila } of Object.values(FAMILIAS_CONTINGENTE)) expect(hoja[`B${fila}`].v).toBe(nombre);
  });

  it("llena las celdas amarillas y conserva las fórmulas con su valor", async () => {
    const original = hojaDe(await plantilla());
    const hoja = hojaDe(await libroRiesgos(await plantilla(), { proyecto, presupuesto, fecha: "2026-12-23" }));
    const r = resultadoContingente(presupuesto)!;
    expect([hoja.C5.v, hoja.C6.v, hoja.H6.v, hoja.H7.v]).toEqual([proyecto.nombre, "Apía, Balboa", "Fiducia", "23/12/2026"]);
    expect([hoja.D11.v, hoja.D12.v, hoja.H12.v]).toEqual(["No", "Sí", "No"]);
    expect([hoja.D28.v, hoja.E28.v, hoja.F28.v, hoja.G28.v, hoja.H28.v]).toEqual(["Contingente", "Media", "Alto", "Equipos importados & dólar.", "ALTO"]);
    expect([hoja.D43.v, hoja.H43.v, hoja.H26.v]).toEqual(["Cubierto", "CUBIERTO", "NO APLICA"]);
    expect([hoja.C8.v, hoja.D52.v, hoja.D61.v, hoja.C19.v]).toEqual([r.sinContingente, 4_760_000, 4_760_000, 4_760_000]);
    expect(hoja.G18.v).toBeCloseTo(r.porcentaje!, 8);
    for (const celda of ["G18", "C19", "B20", "D61", "H26", "H43"]) expect(hoja[celda].f).toBe(original[celda].f);
    expect(hoja.D54.v).toBe(0);
  });

  it("agranda la fila de un texto largo y no encoge las demás", async () => {
    const largo = { ...presupuesto, riesgos: { ...presupuesto.riesgos!, eventos: presupuesto.riesgos!.eventos.map((e) => (e.id === "trm" ? { ...e, razon: "Una razón larga. ".repeat(25) } : e)) } };
    const altos = async (bytes: Uint8Array) => XLSX.read(bytes, { cellStyles: true }).Sheets["Matriz contingente"]["!rows"]!.map((r) => r?.hpt);
    const antes = await altos(await plantilla());
    const despues = await altos(await libroRiesgos(await plantilla(), { proyecto, presupuesto: largo, fecha: "2026-12-23" }));
    expect(despues[27]).toBeGreaterThan(130);
    expect(despues[42]).toBe(antes[42]);
    expect(despues[29]).toBe(antes[29]);
  });

  it("con la matriz incompleta deja el resultado por completar", async () => {
    const incompleto = { ...presupuesto, riesgos: { ...presupuesto.riesgos!, costos: [] } };
    const hoja = hojaDe(await libroRiesgos(await plantilla(), { proyecto, presupuesto: incompleto, fecha: "2026-12-23" }));
    expect(hoja.G18.v).toBe("POR COMPLETAR");
    expect(hoja.D52?.v).toBeUndefined();
  });
});
