import { describe, expect, it } from "vitest";
import { cronogramaCompleto, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { huellasInsumos, insumosCambiados, mensajeInsumosCambiados } from "./huella-insumos";

type Datos = Parameters<typeof huellasInsumos>[0];

const base = {
  proyecto: {
    nombre: "Dotación de sedes educativas",
    bpin: null,
    entidad: "Apartadó",
    contribuyente: null,
    departamento: "Antioquia",
    municipios: ["Apartadó"],
    descripcion: null,
    modalidad: null,
    opcion: null,
    fase: null,
    lineaInversion: null,
    tipoIntervencion: null,
    tipologia: null,
  },
  documentos: [{ id: "d1", nombre: "MGA.pdf", mimeType: "application/pdf", storagePath: "p/d1.pdf", tamanoBytes: 1000, texto: null }],
  idea: null,
  evaluacion: null,
  presupuesto: { presupuesto: presupuestoCompleto, cronograma: cronogramaCompleto },
  alcance: null,
} as unknown as Datos;

describe("insumosCambiados", () => {
  it("no ve cambios si los insumos son los mismos", () => {
    expect(insumosCambiados(huellasInsumos(base), huellasInsumos(structuredClone(base)))).toEqual([]);
  });

  it("no cuenta como cambio que el primer paso extraiga el texto de un documento", () => {
    const conTexto = {
      ...base,
      documentos: base.documentos.map((d) => ({ ...d, texto: { version: 3, estado: "listo", paginas: 4, texto: "…", sha256: "abc" } })),
    } as unknown as Datos;
    expect(insumosCambiados(huellasInsumos(base), huellasInsumos(conTexto))).toEqual([]);
  });

  it("señala cada insumo que cambió", () => {
    const cambiado = {
      ...base,
      proyecto: { ...base.proyecto, municipios: ["Apartadó", "Turbo"] },
      presupuesto: { ...base.presupuesto!, cronograma: [] },
    } as unknown as Datos;
    expect(insumosCambiados(huellasInsumos(base), huellasInsumos(cambiado))).toEqual(["ficha", "presupuesto"]);
  });

  it("señala un alcance nuevo, y una corrida que no guardó su huella no lo compara", () => {
    const conAlcance = { ...base, alcance: { texto: "161 sedes" } } as unknown as Datos;
    const { alcance: _alcance, ...deAntes } = huellasInsumos(base);
    expect(insumosCambiados(huellasInsumos(base), huellasInsumos(conAlcance))).toEqual(["alcance"]);
    expect(_alcance && insumosCambiados(deAntes, huellasInsumos(conAlcance))).toEqual([]);
  });

  it("señala un documento nuevo en el expediente", () => {
    const otro = { ...base.documentos[0], id: "d2", storagePath: "p/d2.pdf" };
    const conOtro = { ...base, documentos: [...base.documentos, otro] } as Datos;
    expect(insumosCambiados(huellasInsumos(base), huellasInsumos(conOtro))).toEqual(["expediente"]);
  });
});

describe("mensajeInsumosCambiados", () => {
  it("nombra lo que cambió", () => {
    expect(mensajeInsumosCambiados(["presupuesto"])).toMatch(/^cambió el presupuesto o el cronograma mientras se redactaba\./);
    expect(mensajeInsumosCambiados(["ficha", "idea", "evaluacion"])).toMatch(
      /^cambiaron la ficha del proyecto, la idea aprobada y la evaluación aprobada mientras/,
    );
  });
});
