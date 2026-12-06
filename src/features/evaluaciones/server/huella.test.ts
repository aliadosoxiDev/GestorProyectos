import { describe, expect, it, vi } from "vitest";
import type { Requisito } from "@/db/schema";
import type { DocumentoConTexto } from "@/features/proyectos/server/textos-expediente";
import type { EntradaEvaluador } from "./agente-evaluador";

// Sin entorno ni worker: el modelo es fijo y no se llama a la IA.
const modeloActual = vi.hoisted(() => ({ id: "modelo-a" }));
vi.mock("@/lib/ai/models", () => ({
  nombreModelo: async () => modeloActual.id,
  muestreoDeterminista: () => ({ temperature: 0 }),
}));

const { huellaEvaluacion } = await import("./huella");

const proyecto: EntradaEvaluador["proyecto"] = {
  id: "6a0c3d1e-2f4b-4c5d-8e9f-0a1b2c3d4e5f",
  nombre: "Dotación TIC",
  entidad: "Gobernación de Risaralda",
  contribuyente: null,
  municipios: ["Pereira"],
  departamento: "Risaralda",
  modalidad: "oxi_reconstruccion",
  opcion: "fiducia",
  fase: "factibilidad",
  lineaInversion: "educacion",
  tipoIntervencion: "dotacion",
  tipologia: "educacion_computo_tic",
  bpin: "1234",
};

const requisito = { codigo: "R1", nombre: "Carta", descripcion: "Firmada", categoria: "general", obligatorio: true, responsable: null } as Requisito;

const documento: DocumentoConTexto = {
  id: "d1",
  nombre: "carta.pdf",
  mimeType: "application/pdf",
  storagePath: "p/d1.pdf",
  tamanoBytes: 100,
  texto: { version: 3, estado: "texto", paginas: 1, texto: "hola", sha256: "abc" },
} as DocumentoConTexto;

const base = { proyecto, requisitos: [requisito], documentos: [documento] };

describe("huellaEvaluacion", () => {
  it("es la misma con los mismos insumos", async () => {
    expect(await huellaEvaluacion(base)).toBe(await huellaEvaluacion({ ...base }));
  });

  it("no cambia con el texto guardado si el archivo es el mismo", async () => {
    const otroTexto = { ...documento, texto: { ...documento.texto!, texto: "otro" } };
    expect(await huellaEvaluacion({ ...base, documentos: [otroTexto] })).toBe(await huellaEvaluacion(base));
  });

  it("cambia con un documento nuevo, un archivo distinto o otra versión del extractor", async () => {
    const original = await huellaEvaluacion(base);
    const otroArchivo = { ...documento, texto: { ...documento.texto!, sha256: "def" } };
    const otraVersion = { ...documento, texto: { ...documento.texto!, version: 4 } };
    const nuevo = { ...documento, id: "d2", nombre: "mga.pdf", texto: { ...documento.texto!, sha256: "xyz" } };
    for (const documentos of [[otroArchivo], [otraVersion], [documento, nuevo]]) {
      expect(await huellaEvaluacion({ ...base, documentos })).not.toBe(original);
    }
  });

  it("cambia con la fase o la tipología del proyecto, el catálogo o el modelo", async () => {
    const original = await huellaEvaluacion(base);
    expect(await huellaEvaluacion({ ...base, proyecto: { ...proyecto, fase: "prefactibilidad" } })).not.toBe(original);
    expect(await huellaEvaluacion({ ...base, proyecto: { ...proyecto, tipologia: "educacion_mobiliario_menaje" } })).not.toBe(original);
    expect(await huellaEvaluacion({ ...base, requisitos: [{ ...requisito, descripcion: "Firmada y vigente" }] })).not.toBe(original);
    modeloActual.id = "modelo-b";
    expect(await huellaEvaluacion(base)).not.toBe(original);
    modeloActual.id = "modelo-a";
  });
});
