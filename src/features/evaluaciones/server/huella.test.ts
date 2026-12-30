import { describe, expect, it, vi } from "vitest";
import type { Presupuesto, Requisito } from "@/db/schema";
import type { DocumentoConTexto } from "@/features/expediente/server/textos-expediente";
import type { EntradaEvaluador } from "./agente-evaluador";

// Sin entorno ni worker: el modelo es fijo y no se llama a la IA.
const modeloActual = vi.hoisted(() => ({ id: "modelo-a" }));
vi.mock("@/lib/ai/models", () => ({
  nombreModelo: async () => modeloActual.id,
  muestreoDeterminista: () => ({ temperature: 0 }),
  presupuestoExpediente: async () => ({ maxTokens: 500_000, maxPaginasArchivo: 0, maxBytesArchivo: 0, pdfComoArchivo: false }),
}));
// La biblioteca de referencia vive en la base: aquí, el índice de prueba.
const indice = vi.hoisted(() => ({ actual: null as unknown }));
vi.mock("@/features/referencia/server/indice", async () => {
  const { INDICE_PRUEBA } = await import("@test/fixtures/indice-referencia");
  indice.actual = INDICE_PRUEBA;
  return { obtenerIndice: async () => indice.actual };
});

const { huellaEvaluacion } = await import("./huella");
const { seccionAlcance } = await import("./agente-evaluador");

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
  origen: "manual",
  createdAt: new Date(0),
  versionId: "v1",
  numero: 1,
  versionCreadaEn: new Date(0),
  mimeType: "application/pdf",
  storagePath: "p/d1.pdf",
  tamanoBytes: 100,
  sha256: "abc",
  referencia: null,
  texto: { version: 3, estado: "texto", paginas: 1, texto: "hola" },
};

const base = { proyecto, requisitos: [requisito], documentos: [documento], presupuesto: null, criterios: null, alcance: null };

const presupuesto: Presupuesto = {
  componentes: [
    {
      id: "c1",
      nombre: "Dotación",
      partidas: [
        {
          id: "p1",
          concepto: "Computador portátil",
          unidad: "unidad",
          valorUnitario: 2_500_000,
          aplicaIva: true,
          flete: 0,
          cantidad: 40,
          cantidadEstimada: false,
          fuentePrecio: { origen: "calculado", referencia: "https://tienda.example/portatil", fecha: "2026-12-01" },
          fuenteCantidad: { origen: "expediente", referencia: "estudios.pdf, pág. 4", fecha: "2026-12-01" },
        },
      ],
    },
  ],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0.05,
  fuenteContingente: null,
};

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
    const otroArchivo = { ...documento, versionId: "v2", sha256: "def" };
    const otraVersion = { ...documento, texto: { ...documento.texto!, version: 4 } };
    const nuevo = { ...documento, id: "d2", versionId: "v3", nombre: "mga.pdf", sha256: "xyz" };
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

  it("cambia si se arma el presupuesto de Estructuración o el equipo corrige una cifra", async () => {
    const sinPresupuesto = await huellaEvaluacion(base);
    const conPresupuesto = await huellaEvaluacion({ ...base, presupuesto: { presupuesto, cronograma: null } });
    expect(conPresupuesto).not.toBe(sinPresupuesto);

    const [componente] = presupuesto.componentes;
    const corregido: Presupuesto = {
      ...presupuesto,
      componentes: [{ ...componente, partidas: [{ ...componente.partidas[0], cantidad: 41 }] }],
    };
    expect(await huellaEvaluacion({ ...base, presupuesto: { presupuesto: corregido, cronograma: null } })).not.toBe(conPresupuesto);
  });

  it("cambia si el equipo aprueba o corrige criterios de la línea", async () => {
    const sinCriterios = await huellaEvaluacion(base);
    const conCriterios = await huellaEvaluacion({ ...base, criterios: "## Requisitos que la lista de chequeo no pide\n- Plan de manejo de residuos de obra." });
    expect(conCriterios).not.toBe(sinCriterios);
    expect(await huellaEvaluacion({ ...base, criterios: "## Requisitos que la lista de chequeo no pide\n- Plan de manejo de residuos." })).not.toBe(conCriterios);
  });

  it("cambia si la ART publica otra versión de un documento que lee el evaluador", async () => {
    const { INDICE_PRUEBA } = await import("@test/fixtures/indice-referencia");
    const original = await huellaEvaluacion(base);
    indice.actual = {
      documentos: INDICE_PRUEBA.documentos.map((d) => (d.id === "manual-operativo-oxi-r" ? { ...d, sha256: "manual-nuevo" } : d)),
    };
    const conManualNuevo = await huellaEvaluacion(base);
    indice.actual = INDICE_PRUEBA;
    expect(conManualNuevo).not.toBe(original);
    expect(await huellaEvaluacion(base)).toBe(original);
  });

  it("cambia si la ART retira un documento que lee el evaluador", async () => {
    const { INDICE_PRUEBA } = await import("@test/fixtures/indice-referencia");
    const original = await huellaEvaluacion(base);
    const sincronizacion = { fuente: "art-oxi-r", origenUrl: null, sincronizadoEn: null, verificadoEn: null, retirado: true };
    indice.actual = {
      documentos: INDICE_PRUEBA.documentos.map((d) => (d.id === "manual-operativo-oxi-r" ? { ...d, sincronizacion } : d)),
    };
    const conRetiro = await huellaEvaluacion(base);
    indice.actual = INDICE_PRUEBA;
    expect(conRetiro).not.toBe(original);
  });

  it("cambia cuando el equipo confirma un alcance o lo cambia", async () => {
    const alcance = { texto: "Sedes o activos: 161.", sedes: 161, componentes: [], municipios: ["Pereira"], municipiosQueSalieron: ["Balboa"], sedesQueSalieron: [] };
    const original = await huellaEvaluacion(base);
    const conAlcance = await huellaEvaluacion({ ...base, alcance });
    expect(conAlcance).not.toBe(original);
    expect(await huellaEvaluacion({ ...base, alcance: { ...alcance, texto: "Sedes o activos: 160." } })).not.toBe(conAlcance);
  });

  it("le dice al evaluador qué salió, sin alargarse", () => {
    const alcance = { texto: "Municipios que salieron: Balboa.", sedes: 161, componentes: [], municipios: ["Pereira"], municipiosQueSalieron: ["Balboa"], sedesQueSalieron: Array.from({ length: 45 }, (_, i) => `Sede ${i}`) };
    const texto = seccionAlcance({ alcance });
    expect(texto).toContain("Municipios que salieron: Balboa.");
    expect(texto).toContain("Sede 39, y 5 más.");
    expect(texto).not.toContain("Sede 40");
    expect(seccionAlcance({ alcance: { ...alcance, sedesQueSalieron: [] } })).not.toContain("Sedes que salieron");
    expect(seccionAlcance({ alcance: null })).toBe("");
  });

  it("cambia al sumar otro departamento, pero no por la lista vacía", async () => {
    const original = await huellaEvaluacion(base);
    expect(await huellaEvaluacion({ ...base, proyecto: { ...proyecto, otrosTerritorios: [] } })).toBe(original);
    const otrosTerritorios = [{ departamento: "Caldas", municipios: ["Palestina"], entidad: "Gobernación de Caldas" }];
    expect(await huellaEvaluacion({ ...base, proyecto: { ...proyecto, otrosTerritorios } })).not.toBe(original);
  });
});
