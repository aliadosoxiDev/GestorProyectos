import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { z } from "zod";
import type { DocumentoExpediente } from "@/db/expediente";
import type { NotaNueva } from "../data/guardar-nota";

const PROYECTO = "0b8f7c1e-1111-4222-8333-444455556666";
const USUARIO = "11111111-2222-4333-8444-555555556666";

const almacen = new Map<string, Uint8Array>();
const subirArchivo = vi.fn(async (ruta: string, bytes: Uint8Array) => {
  almacen.set(ruta, bytes);
});
const descargarDocumento = vi.fn(async (ruta: string) => {
  const b = almacen.get(ruta);
  if (!b) throw new Error(`404: ${ruta}`);
  return b;
});
const listarCarpeta = vi.fn(async (carpeta: string) => ({
  subcarpetas: [],
  archivos: [...almacen.entries()]
    .filter(([r]) => r.startsWith(`${carpeta}/`) && !r.slice(carpeta.length + 1).includes("/"))
    .map(([ruta, b], i) => ({ ruta, creadoEn: 1000 + i, bytes: b.byteLength })),
}));
const guardarNota = vi.fn<(nota: NotaNueva) => Promise<"guardada" | "ya_estaba">>(async () => "guardada");
const expediente = vi.fn<() => Promise<DocumentoExpediente[]>>(async () => []);

vi.mock("@/env", () => ({ env: { mcpClientes: [] } }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/storage", () => ({ subirArchivo, descargarDocumento, listarCarpeta, crearUrlDeDescarga: vi.fn() }));
vi.mock("@/lib/ai/restituir-tildes", () => ({ restituirTildes: async <T>(valor: T) => ({ valor, sinCorregir: false }) }));
vi.mock("@/lib/documentos/compilador-latex", async (original) => ({
  ...(await original<object>()),
  compilarPdf: vi.fn(async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])),
}));
vi.mock("@/lib/documentos/texto-pdf", () => ({ contarPaginasPdf: vi.fn(async () => 1) }));
vi.mock("@/lib/documentos/logo-aliados", () => ({ leerLogosInstitucionales: async () => [] }));
vi.mock("@/features/conversaciones/data/listar-imagenes-expediente", () => ({ listarImagenesExpediente: async () => [] }));
vi.mock("@/features/chat/data/buscar-proyectos-por-referencia", () => ({
  buscarProyectosPorReferencia: async () => [{ id: PROYECTO, nombre: "Dotación Risaralda", bpin: null, idMga: null, entidad: null }],
}));
vi.mock("@/features/proyectos/data/obtener-estado-proyecto", () => ({ obtenerEstadoProyecto: async () => "en_formulacion" }));
vi.mock("@/features/ideacion/data/obtener-ultima-ideacion", () => ({ obtenerUltimaIdeacion: async () => undefined }));
vi.mock("@/db/expediente", () => ({ expedienteConMetadatos: expediente }));
vi.mock("../data/guardar-nota", () => ({ guardarNota }));

const { herramientasArchivosMcp } = await import("./herramientas-archivos");
const { responderHerramienta } = await import("./servidor");

const herramienta = (nombre: string, origen = "https://app.aliados.test") =>
  herramientasArchivosMcp(origen).find((h) => h.nombre === nombre)!;

const ejecutar = (nombre: string, entrada: Record<string, unknown>) =>
  herramienta(nombre).ejecutar({ proyecto: "Dotación Risaralda", ...entrada }, USUARIO);

const docValido = {
  noDebeDecir: [],
  propuesto: ["Vigencia de la oferta de 90 días"],
  formatos: ["docx"],
  para: "externo",
  titulo: "Resumen ejecutivo de dotación",
  secciones: [
    {
      encabezado: "Objeto",
      texto: "Se presenta el resumen ejecutivo del proyecto de dotación de mobiliario escolar para las sedes focalizadas del municipio.",
    },
  ],
};

function libroXlsxBytes(filas: (string | number)[][], nombreHoja = "Sedes"): Uint8Array {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), nombreHoja);
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

beforeEach(() => {
  almacen.clear();
  subirArchivo.mockReset().mockImplementation(async (ruta: string, bytes: Uint8Array) => {
    almacen.set(ruta, bytes);
  });
  descargarDocumento.mockClear();
  listarCarpeta.mockClear();
  guardarNota.mockClear();
  expediente.mockReset().mockResolvedValue([]);
});

describe("herramientasArchivosMcp", () => {
  it("los esquemas anunciados quedan cerca de la meta de 6.000 caracteres", () => {
    for (const h of herramientasArchivosMcp()) {
      const tam = JSON.stringify(z.toJSONSchema(h.esquema)).length;
      expect(tam, `${h.nombre} (${tam} chars)`).toBeLessThanOrEqual(7000);
    }
  });

  it("genera un documento en Word, crea el chat que dice que lo hizo Claude y un reintento idéntico no duplica", async () => {
    const r1 = (await ejecutar("generarDocumento", docValido)) as { archivos: { archivo: string; descarga: string }[]; chat: string; yaEstaba?: boolean };
    expect(r1.archivos).toHaveLength(1);
    expect(r1.archivos[0].descarga).toMatch(new RegExp(`^https://app\\.aliados\\.test/api/documentos-hugo/${PROYECTO}/`));
    expect(r1.chat).toBe("Claude: Resumen ejecutivo de dotación");
    expect(guardarNota).toHaveBeenCalledTimes(1);
    expect(guardarNota.mock.calls[0][0]).toMatchObject({
      proyectoId: PROYECTO,
      usuarioId: USUARIO,
      equipo: "Generé un documento desde Claude: Resumen ejecutivo de dotación",
    });
    expect(guardarNota.mock.calls[0][0].hugo).toContain("Archivo generado en Claude");
    expect(guardarNota.mock.calls[0][0].hugo).toContain("/api/documentos-hugo/");
    expect(guardarNota.mock.calls[0][0].hugo).toContain("Vigencia de la oferta de 90 días");

    const subidasPrimera = subirArchivo.mock.calls.length;
    expect(subidasPrimera).toBe(3); // .docx + .json fuente + .json con manifiesto

    // Reintento idéntico: conserva `propuesto` en respuesta y chat, usa claveId del archivo y no vuelve a subir.
    const r2 = (await ejecutar("generarDocumento", docValido)) as { archivos: { archivo: string }[]; yaEstaba?: boolean; propuesto?: string[] };
    expect(r2.yaEstaba).toBe(true);
    expect(r2.archivos[0].archivo).toBe(r1.archivos[0].archivo);
    expect(r2.propuesto).toEqual(["Vigencia de la oferta de 90 días"]);
    expect(subirArchivo).toHaveBeenCalledTimes(subidasPrimera);
    expect(guardarNota.mock.calls[1][0].claveId).toBe(guardarNota.mock.calls[0][0].claveId);
    expect(guardarNota.mock.calls[1][0].hugo).toContain("Vigencia de la oferta de 90 días");
  });

  it("bloquea pasajes internos y noDebeDecir en documentos externos y marca isError", async () => {
    const r = await responderHerramienta(
      herramienta("generarDocumento"),
      {
        proyecto: "Dotación Risaralda",
        ...docValido,
        secciones: [{ encabezado: "Objeto", texto: "La gerencia debe quedar fortalecida en equipo para cubrir la formulación." }],
      },
      USUARIO,
    );
    expect(r.isError).toBe(true);
    expect((r.content[0] as { text: string }).text).toContain("alguien de afuera");
    expect(subirArchivo).not.toHaveBeenCalled();
  });

  it("edita un documento generado sin sobrescribir el anterior y rechaza editar uno de otro proyecto", async () => {
    const r1 = (await ejecutar("generarDocumento", docValido)) as { archivos: { archivo: string }[] };
    const r2 = (await ejecutar("editarDocumento", {
      archivo: r1.archivos[0].archivo,
      titulo: "Resumen ejecutivo actualizado",
      secciones: [{ accion: "reemplazar", posicion: 1, seccion: { encabezado: "Objeto", texto: "Versión ajustada del resumen ejecutivo para la reunión con la alcaldía municipal." } }],
    })) as { archivos: { archivo: string }[]; cambios: string[] };

    expect(r2.archivos).toHaveLength(1);
    expect(r2.archivos[0].archivo).not.toBe(r1.archivos[0].archivo);
    expect(r2.cambios.length).toBeGreaterThan(0);

    // Archivo de otro proyecto se rechaza.
    const ajeno = (await ejecutar("editarDocumento", {
      archivo: `aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/${r1.archivos[0].archivo.split("/")[1]}`,
      titulo: "Intento ajeno",
    })) as { error: string };
    expect(ajeno.error).toContain("otro proyecto");
  });

  it("generarExcel devuelve avisos revisables sin memoria en el proceso y solo entrega con aceptarAvisos=true", async () => {
    const libroConIvaMalo = {
      para: "externo",
      titulo: "Cuadro de cotización",
      hojas: [
        {
          nombre: "Uniformes",
          columnas: [
            { titulo: "Prenda", tipo: "texto" },
            { titulo: "Valor", tipo: "pesos", llenar: true },
            { titulo: "Valor con IVA", tipo: "pesos", formula: "{Valor} * 19%" },
          ],
          filas: [["Chaqueta", "", ""]],
        },
      ],
    };

    // Llamada 1 sin aceptarAvisos: rechaza y devuelve `avisos`.
    const r1 = (await ejecutar("generarExcel", libroConIvaMalo)) as { archivos: unknown[]; avisos?: string[]; error?: string };
    expect(r1.archivos).toEqual([]);
    expect(r1.avisos?.length).toBeGreaterThan(0);
    expect(r1.error).toContain("aceptarAvisos");

    // Llamada 2 sin aceptarAvisos: sin memoria sigue rechazando (no se cuela en el segundo intento).
    const r2 = (await ejecutar("generarExcel", libroConIvaMalo)) as { archivos: unknown[]; avisos?: string[] };
    expect(r2.archivos).toEqual([]);
    expect(r2.avisos?.length).toBeGreaterThan(0);

    // Llamada 3 con aceptarAvisos=true: entrega y anota el aviso en el chat.
    const r3 = (await ejecutar("generarExcel", { ...libroConIvaMalo, aceptarAvisos: true })) as { archivos: { archivo: string }[]; cotejo?: string; revision?: string[] };
    expect(r3.archivos).toHaveLength(1);
    expect(r3.cotejo).toBe("sin_cotejar");
    expect(r3.revision?.length).toBeGreaterThan(0);
    expect(guardarNota.mock.calls[0][0].hugo).toContain("Revisa esto en el Excel");
    expect(guardarNota.mock.calls[0][0].hugo).toContain("Sin cotejar");

    // Llamada 4 volviendo a aceptarAvisos=false: rechaza igual que la primera vez (no oculta avisos al recuperar).
    const r4 = (await ejecutar("generarExcel", { ...libroConIvaMalo, aceptarAvisos: false })) as { archivos: unknown[]; avisos?: string[]; error?: string };
    expect(r4.archivos).toEqual([]);
    expect(r4.avisos?.length).toBeGreaterThan(0);
    expect(r4.error).toContain("aceptarAvisos");
  });

  it("generarExcel coteja contra el libro del expediente citado en fuentes y atrapa una fila faltante o cifra cambiada", async () => {
    const rutaFuente = `${PROYECTO}/sedes.xlsx`;
    almacen.set(
      rutaFuente,
      libroXlsxBytes([
        ["Municipio", "Sede", "Código DANE", "Portátiles"],
        ["Circasia", "San Juan", "063001057931", 40],
        ["Circasia", "Llano Grande", "063001026226", 17],
        ["Circasia", "La Mesa", "063001054580", 47],
        ["Filandia", "El Roble", "063001019494", 55],
      ]),
    );
    expediente.mockResolvedValue([
      {
        id: "doc-1",
        versionId: "ver-1",
        nombre: "Dotacion Quindio.xlsx",
        storagePath: rutaFuente,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        tamanoBytes: 1024,
        categoria: null,
        paginas: null,
        estadoTexto: "texto",
        resumen: null,
        createdAt: new Date(),
        versionCreadaEn: new Date(),
      } as unknown as DocumentoExpediente,
    ]);

    const conFaltante = {
      para: "interno",
      titulo: "Sedes de Circasia",
      fuentes: ["Dotacion Quindio.xlsx, hoja Sedes"],
      hojas: [
        {
          nombre: "Circasia",
          columnas: [
            { titulo: "Municipio", tipo: "texto" },
            { titulo: "Sede", tipo: "texto" },
            { titulo: "Código DANE", tipo: "texto" },
            { titulo: "Portátiles", tipo: "numero" },
          ],
          filas: [
            ["Circasia", "San Juan", "63001057931", "40"],
            ["Circasia", "Llano Grande", "63001026226", "17"],
          ],
        },
      ],
    };

    const r = (await ejecutar("generarExcel", conFaltante)) as { archivos: unknown[]; avisos?: string[]; cotejadas?: { hoja: string; documento: string }[] };
    expect(r.archivos).toEqual([]);
    expect(r.cotejadas).toMatchObject([{ hoja: "Circasia", documento: "Dotacion Quindio.xlsx" }]);
    expect(r.avisos?.join(" ")).toContain("La Mesa");
  });

  it("generarExcel exige nombre exacto de fuente, pide desambiguar si se repite y marca «sin cotejar» si ninguna hoja se comparó", async () => {
    const rutaAnterior = `${PROYECTO}/anterior.xlsx`;
    almacen.set(rutaAnterior, libroXlsxBytes([["Sede", "Cantidad"], ["Loma", 12], ["Norte", 23]]));
    expediente.mockResolvedValue([
      {
        id: "doc-ant", versionId: "ver-ant", nombre: "Anterior sedes.xlsx", storagePath: rutaAnterior,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", tamanoBytes: 1024,
        categoria: null, paginas: null, estadoTexto: "texto", resumen: null, createdAt: new Date(), versionCreadaEn: new Date(),
      } as unknown as DocumentoExpediente,
    ]);

    // Citar sedes.xlsx NO empareja Anterior sedes.xlsx.
    const noCoincide = (await ejecutar("generarExcel", {
      para: "interno",
      titulo: "Cifra sin coincidencia",
      fuentes: ["sedes.xlsx"],
      hojas: [{ nombre: "Resumen", columnas: [{ titulo: "Sede", tipo: "texto" }, { titulo: "Cantidad", tipo: "numero" }], filas: [["Loma", "999"]] }],
    })) as { cotejo?: string; cotejadas?: unknown[]; sinCotejar?: string[]; aviso?: string };
    expect(noCoincide.cotejo).toBe("sin_cotejar");
    expect(noCoincide.cotejadas).toBeUndefined();
    expect(noCoincide.sinCotejar).toEqual(["Resumen"]);
    expect(noCoincide.aviso).toContain("Sin cotejar");
    expect(guardarNota.mock.calls[0][0].hugo).toContain("Sin cotejar");

    // Incluso citando el nombre exacto, una hoja de 1 fila que el comparador salta queda «sin cotejar».
    const unaFila = (await ejecutar("generarExcel", {
      para: "interno",
      titulo: "Una sola fila",
      fuentes: ["Anterior sedes.xlsx"],
      hojas: [{ nombre: "Resumen", columnas: [{ titulo: "Sede", tipo: "texto" }, { titulo: "Cantidad", tipo: "numero" }], filas: [["Loma", "999"]] }],
    })) as { cotejo?: string; cotejadas?: unknown[]; sinCotejar?: string[] };
    expect(unaFila.cotejo).toBe("sin_cotejar");
    expect(unaFila.cotejadas).toBeUndefined();
    expect(unaFila.sinCotejar).toEqual(["Resumen"]);

    // Dos libros con el mismo nombre base en carpetas distintas: pide ruta exacta con candidatos.
    expediente.mockResolvedValue([
      {
        id: "d1", versionId: "v1", nombre: "2025/Sedes.xlsx", storagePath: rutaAnterior,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", tamanoBytes: 1024,
        categoria: null, paginas: null, estadoTexto: "texto", resumen: null, createdAt: new Date(), versionCreadaEn: new Date(),
      } as unknown as DocumentoExpediente,
      {
        id: "d2", versionId: "v2", nombre: "2026/Sedes.xlsx", storagePath: rutaAnterior,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", tamanoBytes: 1024,
        categoria: null, paginas: null, estadoTexto: "texto", resumen: null, createdAt: new Date(), versionCreadaEn: new Date(),
      } as unknown as DocumentoExpediente,
    ]);
    const ambiguo = (await ejecutar("generarExcel", {
      para: "interno",
      titulo: "Ambiguo",
      fuentes: ["Sedes.xlsx"],
      hojas: [{ nombre: "Resumen", columnas: [{ titulo: "Sede", tipo: "texto" }, { titulo: "Cantidad", tipo: "numero" }], filas: [["Loma", "12"], ["Norte", "23"]] }],
    })) as { error?: string; candidatos?: string[] };
    expect(ambiguo.error).toContain("varios libros");
    expect(ambiguo.candidatos).toEqual(["2025/Sedes.xlsx", "2026/Sedes.xlsx"]);
  });

  it("falla si no se puede guardar la fuente editable JSON o si falla listarCarpeta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    subirArchivo.mockImplementation(async (ruta: string, bytes: Uint8Array) => {
      if (ruta.endsWith(".json")) throw new Error("storage json down");
      almacen.set(ruta, bytes);
    });
    const sinFuente = await responderHerramienta(herramienta("generarDocumento"), { proyecto: "Dotación Risaralda", ...docValido }, USUARIO);
    expect(sinFuente.isError).toBe(true);
    expect(guardarNota).not.toHaveBeenCalled();

    subirArchivo.mockImplementation(async (ruta: string, bytes: Uint8Array) => { almacen.set(ruta, bytes); });
    listarCarpeta.mockRejectedValueOnce(new Error("timeout al listar"));
    const sinListar = await responderHerramienta(herramienta("generarDocumento"), { proyecto: "Dotación Risaralda", ...docValido }, USUARIO);
    expect(sinListar.isError).toBe(true);
    expect(guardarNota).not.toHaveBeenCalled();
  });

  it("los errores de editarDocumento no nombran herramientas inexistentes en MCP", async () => {
    const excel = (await ejecutar("generarExcel", {
      para: "interno",
      titulo: "Cuadro",
      hojas: [{ nombre: "H1", columnas: [{ titulo: "Ítem", tipo: "texto" }], filas: [["A"]] }],
    })) as { archivos: { archivo: string }[] };
    const errExcel = (await ejecutar("editarDocumento", { archivo: excel.archivos[0].archivo, titulo: "Otro" })) as { error: string };
    expect(errExcel.error).toContain("leerArchivoDeHugo");
    expect(errExcel.error).not.toContain("leerDocumentoGenerado");

    const idLatex = "aaaaaaaa-bbbb-4ccc-8ddd-111111111111";
    almacen.set(
      `${PROYECTO}/generados/${idLatex}-libre.json`,
      new TextEncoder().encode(JSON.stringify({ latex: { titulo: "Libre", cuerpo: "\\documentclass{article}" } })),
    );
    const errLatex = (await ejecutar("editarDocumento", { archivo: `${PROYECTO}/${idLatex}-libre.pdf`, titulo: "Otro" })) as { error: string };
    expect(errLatex.error).not.toContain("editarLatex");
    expect(errLatex.error).not.toContain("generarLatex");
    expect(errLatex.error).toContain("hilo de Hugo");
  });

  it("generarExcel avisa «sin cotejar» cuando no se citan fuentes aunque haya Excel en el expediente", async () => {
    expediente.mockResolvedValue([
      {
        id: "doc-1",
        versionId: "ver-1",
        nombre: "Dotacion Quindio.xlsx",
        storagePath: `${PROYECTO}/sedes.xlsx`,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        tamanoBytes: 1024,
        categoria: null,
        paginas: null,
        estadoTexto: "texto",
        resumen: null,
        createdAt: new Date(),
        versionCreadaEn: new Date(),
      } as unknown as DocumentoExpediente,
    ]);

    const r = (await ejecutar("generarExcel", {
      para: "externo",
      titulo: "Lista simple",
      hojas: [{ nombre: "Items", columnas: [{ titulo: "Ítem", tipo: "texto" }, { titulo: "Cantidad", tipo: "numero" }], filas: [["Silla", "10"]] }],
    })) as { archivos: unknown[]; cotejo?: string; aviso?: string };
    expect(r.archivos).toHaveLength(1);
    expect(r.cotejo).toBe("sin_cotejar");
    expect(r.aviso).toContain("Sin cotejar");
  });

  it("ronda de ataque de 10 libros distintos: completo solo con cobertura total, parcial nombra columnas/libros y discrepancias piden aceptación", async () => {
    const docExp = (id: string, versionId: string, nombre: string, ruta: string): DocumentoExpediente =>
      ({
        id, versionId, nombre, storagePath: ruta,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", tamanoBytes: 1024,
        categoria: null, paginas: null, estadoTexto: "texto", resumen: null, createdAt: new Date(), versionCreadaEn: new Date(),
      }) as unknown as DocumentoExpediente;

    // 1. Equipos_Salud_2027.xlsx: fiel + fórmula (fórmula no cuenta como escrita a mano) -> completo.
    almacen.set(`${PROYECTO}/b1.xlsx`, libroXlsxBytes([
      ["Centro", "Camillas", "Valor unitario"],
      ["Norte", 10, 500000], ["Sur", 8, 500000], ["Este", 6, 500000], ["Oeste", 4, 500000],
    ]));
    expediente.mockResolvedValue([docExp("b1", "v1", "Equipos_Salud_2027.xlsx", `${PROYECTO}/b1.xlsx`)]);
    const r1 = (await ejecutar("generarExcel", {
      para: "interno", titulo: "Libro 1", fuentes: ["Equipos_Salud_2027.xlsx"],
      hojas: [{
        nombre: "Salud",
        columnas: [
          { titulo: "Centro", tipo: "texto" },
          { titulo: "Camillas", tipo: "numero" },
          { titulo: "Valor unitario", tipo: "pesos" },
          { titulo: "Total", tipo: "pesos", formula: "{Camillas} * {Valor unitario}", sumar: true },
        ],
        filas: [["Norte", "10", "500000", ""], ["Sur", "8", "500000", ""], ["Este", "6", "500000", ""], ["Oeste", "4", "500000", ""]],
      }],
    })) as { cotejo?: string; columnasSinComparar?: unknown[]; librosSinUsar?: unknown[] };
    expect(r1.cotejo).toBe("completo");
    expect(r1.columnasSinComparar).toBeUndefined();
    expect(r1.librosSinUsar).toBeUndefined();

    // 2. Puestos_Salud.xlsx: columna renombrada con cifras inventadas -> parcial nombrando la columna.
    almacen.set(`${PROYECTO}/b2.xlsx`, libroXlsxBytes([["Puesto", "Camas"], ["A", 12], ["B", 15], ["C", 20]]));
    expediente.mockResolvedValue([docExp("b2", "v1", "Puestos_Salud.xlsx", `${PROYECTO}/b2.xlsx`)]);
    const r2 = (await ejecutar("generarExcel", {
      para: "interno", titulo: "Libro 2", fuentes: ["Puestos_Salud.xlsx"],
      hojas: [{
        nombre: "Puestos",
        columnas: [{ titulo: "Puesto", tipo: "texto" }, { titulo: "Dotacion nueva", tipo: "numero" }],
        filas: [["A", "999"], ["B", "888"], ["C", "777"]],
      }],
    })) as { cotejo?: string; columnasSinComparar?: { hoja: string; columnas: string[] }[]; aviso?: string };
    expect(r2.cotejo).toBe("parcial");
    expect(r2.columnasSinComparar).toEqual([{ hoja: "Puestos", columnas: ["Dotacion nueva"] }]);
    expect(r2.aviso).toContain("Dotacion nueva");

    // 3. Vias_Terciarias.xlsx: mismo título, todas las cifras distintas -> rechaza en MCP; al aceptar queda parcial.
    almacen.set(`${PROYECTO}/b3.xlsx`, libroXlsxBytes([["Tramo", "Kilometros"], ["T1", 12], ["T2", 8], ["T3", 5], ["T4", 15]]));
    expediente.mockResolvedValue([docExp("b3", "v1", "Vias_Terciarias.xlsx", `${PROYECTO}/b3.xlsx`)]);
    const req3 = {
      para: "interno", titulo: "Libro 3", fuentes: ["Vias_Terciarias.xlsx"],
      hojas: [{
        nombre: "Vias",
        columnas: [{ titulo: "Tramo", tipo: "texto" }, { titulo: "Kilometros", tipo: "numero" }],
        filas: [["T1", "90"], ["T2", "80"], ["T3", "70"], ["T4", "60"]],
      }],
    };
    const r3Rech = (await ejecutar("generarExcel", req3)) as { archivos: unknown[]; avisos?: string[] };
    expect(r3Rech.archivos).toEqual([]);
    expect(r3Rech.avisos?.join(" ")).toContain("mayoría de sus cifras difiere");
    const r3Ok = (await ejecutar("generarExcel", { ...req3, aceptarAvisos: true })) as { cotejo?: string; columnasSinComparar?: { hoja: string; columnas: string[] }[] };
    expect(r3Ok.cotejo).toBe("parcial");
    expect(r3Ok.columnasSinComparar).toEqual([{ hoja: "Vias", columnas: ["Kilometros"] }]);

    // 4. Acueductos_Veredales.xlsx: mismo título, 3 de 4 cifras cambiadas -> rechaza en MCP.
    almacen.set(`${PROYECTO}/b4.xlsx`, libroXlsxBytes([["Vereda", "Usuarios"], ["V1", 100], ["V2", 200], ["V3", 300], ["V4", 400]]));
    expediente.mockResolvedValue([docExp("b4", "v1", "Acueductos_Veredales.xlsx", `${PROYECTO}/b4.xlsx`)]);
    const r4 = (await ejecutar("generarExcel", {
      para: "interno", titulo: "Libro 4", fuentes: ["Acueductos_Veredales.xlsx"],
      hojas: [{
        nombre: "Acueductos",
        columnas: [{ titulo: "Vereda", tipo: "texto" }, { titulo: "Usuarios", tipo: "numero" }],
        filas: [["V1", "100"], ["V2", "999"], ["V3", "888"], ["V4", "777"]],
      }],
    })) as { archivos: unknown[]; avisos?: string[] };
    expect(r4.archivos).toEqual([]);
    expect(r4.avisos?.join(" ")).toContain("Usuarios");

    // 5. Puentes_Peatonales.xlsx: 1 de 4 cifras cambiadas -> rechaza señalando fila exacta.
    almacen.set(`${PROYECTO}/b5.xlsx`, libroXlsxBytes([["Puente", "Metros"], ["P1", 30], ["P2", 45], ["P3", 60], ["P4", 25]]));
    expediente.mockResolvedValue([docExp("b5", "v1", "Puentes_Peatonales.xlsx", `${PROYECTO}/b5.xlsx`)]);
    const r5 = (await ejecutar("generarExcel", {
      para: "interno", titulo: "Libro 5", fuentes: ["Puentes_Peatonales.xlsx"],
      hojas: [{
        nombre: "Puentes",
        columnas: [{ titulo: "Puente", tipo: "texto" }, { titulo: "Metros", tipo: "numero" }],
        filas: [["P1", "30"], ["P2", "45"], ["P3", "65"], ["P4", "25"]],
      }],
    })) as { archivos: unknown[]; avisos?: string[] };
    expect(r5.archivos).toEqual([]);
    expect(r5.avisos?.join(" ")).toContain("65 en vez de 60");

    // 6. Nombres con paréntesis y coma + segundo libro citado sin usar -> parcial nombrando libro sin usar.
    almacen.set(`${PROYECTO}/b6a.xlsx`, libroXlsxBytes([["Sede", "Sillas"], ["S1", 20], ["S2", 30], ["S3", 40]]));
    almacen.set(`${PROYECTO}/b6b.xlsx`, libroXlsxBytes([["Proveedor", "Oferta"], ["X", 100], ["Y", 200]]));
    expediente.mockResolvedValue([
      docExp("b6a", "v1", "Mobiliario (1).xlsx", `${PROYECTO}/b6a.xlsx`),
      docExp("b6b", "v1", "Precios, versión final.xlsx", `${PROYECTO}/b6b.xlsx`),
    ]);
    const r6 = (await ejecutar("generarExcel", {
      para: "interno", titulo: "Libro 6", fuentes: ["Mobiliario (1).xlsx", "Precios, versión final.xlsx"],
      hojas: [{
        nombre: "Sillas",
        columnas: [{ titulo: "Sede", tipo: "texto" }, { titulo: "Sillas", tipo: "numero" }],
        filas: [["S1", "20"], ["S2", "30"], ["S3", "40"]],
      }],
    })) as { cotejo?: string; librosSinUsar?: string[] };
    expect(r6.cotejo).toBe("parcial");
    expect(r6.librosSinUsar).toEqual(["Precios, versión final.xlsx"]);

    // 7. Brigadas_Medicas.xlsx: dos libros con el mismo nombre exacto -> abre ambos y lo avisa.
    almacen.set(`${PROYECTO}/b7a.xlsx`, libroXlsxBytes([["Brigada", "Pacientes"], ["B1", 50], ["B2", 70]]));
    almacen.set(`${PROYECTO}/b7b.xlsx`, libroXlsxBytes([["Brigada", "Pacientes"], ["B3", 80], ["B4", 90]]));
    expediente.mockResolvedValue([
      docExp("b7a", "v1", "Brigadas_Medicas.xlsx", `${PROYECTO}/b7a.xlsx`),
      docExp("b7b", "v1", "Brigadas_Medicas.xlsx", `${PROYECTO}/b7b.xlsx`),
    ]);
    const r7 = (await ejecutar("generarExcel", {
      para: "interno", titulo: "Libro 7", fuentes: ["Brigadas_Medicas.xlsx"],
      hojas: [{
        nombre: "Brigadas",
        columnas: [{ titulo: "Brigada", tipo: "texto" }, { titulo: "Pacientes", tipo: "numero" }],
        filas: [["B1", "50"], ["B2", "70"]],
      }],
    })) as { cotejo?: string; aviso?: string };
    expect(r7.cotejo).toBe("completo");
    expect(r7.aviso).toContain("mismo nombre");

    // 8. Aulas_Norte.xlsx: columna `llenar: true` no cuenta como escrita a mano -> completo.
    almacen.set(`${PROYECTO}/b8.xlsx`, libroXlsxBytes([["Aula", "Mesas"], ["A1", 15], ["A2", 18], ["A3", 22]]));
    expediente.mockResolvedValue([docExp("b8", "v1", "Aulas_Norte.xlsx", `${PROYECTO}/b8.xlsx`)]);
    const r8 = (await ejecutar("generarExcel", {
      para: "externo", titulo: "Libro 8", fuentes: ["Aulas_Norte.xlsx"],
      hojas: [{
        nombre: "Aulas",
        columnas: [
          { titulo: "Aula", tipo: "texto" },
          { titulo: "Mesas", tipo: "numero" },
          { titulo: "Precio unitario", tipo: "pesos", llenar: true },
        ],
        filas: [["A1", "15", ""], ["A2", "18", ""], ["A3", "22", ""]],
      }],
    })) as { cotejo?: string };
    expect(r8.cotejo).toBe("completo");

    // 9. Canchas_Rurales.xlsx: 2 hojas, una comparada y una de 1 fila -> parcial nombrando hoja sin cotejar.
    almacen.set(`${PROYECTO}/b9.xlsx`, libroXlsxBytes([["Cancha", "Area"], ["C1", 400], ["C2", 520], ["C3", 610]]));
    expediente.mockResolvedValue([docExp("b9", "v1", "Canchas_Rurales.xlsx", `${PROYECTO}/b9.xlsx`)]);
    const r9 = (await ejecutar("generarExcel", {
      para: "interno", titulo: "Libro 9", fuentes: ["Canchas_Rurales.xlsx"],
      hojas: [
        { nombre: "Canchas", columnas: [{ titulo: "Cancha", tipo: "texto" }, { titulo: "Area", tipo: "numero" }], filas: [["C1", "400"], ["C2", "520"], ["C3", "610"]] },
        { nombre: "Resumen", columnas: [{ titulo: "Indicador", tipo: "texto" }, { titulo: "Valor", tipo: "numero" }], filas: [["Total", "1530"]] },
      ],
    })) as { cotejo?: string; sinCotejar?: string[] };
    expect(r9.cotejo).toBe("parcial");
    expect(r9.sinCotejar).toEqual(["Resumen"]);

    // 10. Kits_Escolares.xlsx: v1 -> v2 cambia cifra y el reintento NO reutiliza el cotejo viejo.
    almacen.set(`${PROYECTO}/b10v1.xlsx`, libroXlsxBytes([["Grado", "Kits"], ["Primero", 100], ["Segundo", 120], ["Tercero", 140]]));
    almacen.set(`${PROYECTO}/b10v2.xlsx`, libroXlsxBytes([["Grado", "Kits"], ["Primero", 500], ["Segundo", 120], ["Tercero", 140]]));
    expediente.mockResolvedValue([docExp("b10", "ver-1", "Kits_Escolares.xlsx", `${PROYECTO}/b10v1.xlsx`)]);
    const req10 = {
      para: "interno", titulo: "Libro 10", fuentes: ["Kits_Escolares.xlsx"],
      hojas: [{
        nombre: "Kits",
        columnas: [{ titulo: "Grado", tipo: "texto" }, { titulo: "Kits", tipo: "numero" }],
        filas: [["Primero", "100"], ["Segundo", "120"], ["Tercero", "140"]],
      }],
    };
    const r10v1 = (await ejecutar("generarExcel", req10)) as { cotejo?: string };
    expect(r10v1.cotejo).toBe("completo");

    expediente.mockResolvedValue([docExp("b10", "ver-2", "Kits_Escolares.xlsx", `${PROYECTO}/b10v2.xlsx`)]);
    const r10v2 = (await ejecutar("generarExcel", req10)) as { archivos: unknown[]; avisos?: string[] };
    expect(r10v2.archivos).toEqual([]);
    expect(r10v2.avisos?.join(" ")).toContain("100 en vez de 500");
  });
});
