import JSZip from "jszip";
import * as XLSX from "xlsx";
import { describe, expect, it, vi } from "vitest";
import type { CertificadoRedactado } from "@/db/schema";
import { parrafosDocx } from "@/lib/documentos/docx";
import { descargarDocumento } from "@/lib/storage";
import type { DocumentoExpediente } from "@/db/expediente";
import { lectorDeLibros } from "@/features/expediente/server/lector-libros";
import { anexoDelExpediente, armadorDeTablas, herramientasAnexo, herramientasTablas, libroAnexo } from "./anexo-excel";

vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
import { anchosColumnas, docxCertificado, trozos } from "./docx-certificado";

const certificado: CertificadoRedactado = {
  membrete: "[Membrete de la Gobernación de Risaralda]",
  lugarYFecha: "Pereira, Risaralda, [día] de [mes] de [año]",
  destinatario: [],
  referencia: null,
  quienCertifica: "EL GOBERNADOR DEL DEPARTAMENTO DE RISARALDA",
  verbo: "CERTIFICA",
  verboDespuesDeFicha: false,
  introduccion: ["En su calidad de representante legal & con destino a la ART <sic>:"],
  ficha: [
    { dato: "Nombre del proyecto (MGA)", detalle: "Dotación TIC" },
    { dato: "Código ID MGA", detalle: "1897046" },
  ],
  numerales: [
    {
      titulo: "PRIMERO. Ámbito territorial.",
      parrafos: ["Que los municipios están en el ámbito del Decreto 1261 de 2026."],
      tabla: { columnas: ["Municipio", "Sedes"], filas: [["Apía", "21"], ["Total", "21"]] },
      notas: ["Del total, [número] sedes tienen soporte."],
      vinetas: ["Anexo A."],
    },
  ],
  cierre: ["Se expide a solicitud de la UT."],
  firmas: [{ nombre: "[NOMBRE COMPLETO]", cargo: "Gobernador de Risaralda", entidad: "Departamento de Risaralda" }],
  notaParaLaEntidad: "Validar 69 sedes.",
};

describe("docxCertificado", () => {
  it("pone los logos a la derecha del encabezado en lugar del membrete, sin deformarlos", async () => {
    const png = (ancho: number, alto: number) => {
      const b = new Uint8Array(24);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
      new DataView(b.buffer).setUint32(16, ancho);
      new DataView(b.buffer).setUint32(20, alto);
      return b;
    };
    const logos = [
      { nombre: "Aliados", bytes: png(240, 240), extension: "png" as const, ancho: 240, alto: 240 },
      { nombre: "SMP & ProRisaralda", bytes: png(692, 287), extension: "png" as const, ancho: 692, alto: 287 },
    ];
    const zip = await JSZip.loadAsync(await docxCertificado(certificado, "Proyecto", { logos }));
    const encabezado = await zip.file("word/header1.xml")!.async("string");
    expect(encabezado).not.toContain("Membrete");
    expect(encabezado).toContain('<w:jc w:val="right"/>');
    expect(encabezado).toContain('cx="548640" cy="548640"');
    expect(encabezado).toContain('cx="1322853" cy="548640"');
    expect(encabezado).toContain('name="SMP &amp; ProRisaralda"');
    expect(await zip.file("word/_rels/header1.xml.rels")!.async("string")).toContain('Target="media/logo2.png"');
    expect(zip.file("word/media/logo1.png")).not.toBeNull();

    const sinLogos = await JSZip.loadAsync(await docxCertificado(certificado, "Proyecto"));
    expect(await sinLogos.file("word/header1.xml")!.async("string")).toContain("Membrete de la Gobernación");
    expect(sinLogos.file("word/_rels/header1.xml.rels")).toBeNull();
  });

  it("arma un Word válido con el texto, la tabla, la firma y los marcadores resaltados", async () => {
    const bytes = await docxCertificado(certificado, "Proyecto ID MGA 1897046");
    const textos = (await parrafosDocx(bytes)).map((p) => p.texto);
    expect(textos).toEqual(
      expect.arrayContaining([
        "EL GOBERNADOR DEL DEPARTAMENTO DE RISARALDA",
        "CERTIFICA",
        "En su calidad de representante legal & con destino a la ART <sic>:",
        "PRIMERO. Ámbito territorial. Que los municipios están en el ámbito del Decreto 1261 de 2026.",
        "Apía",
        "[NOMBRE COMPLETO]",
      ]),
    );
    const zip = await JSZip.loadAsync(bytes);
    const documento = await zip.file("word/document.xml")!.async("string");
    expect(documento).toContain('<w:highlight w:val="yellow"/></w:rPr><w:t xml:space="preserve">[día]</w:t>');
    expect(await zip.file("word/footer1.xml")!.async("string")).toContain("Proyecto ID MGA 1897046");
    expect(await zip.file("word/header1.xml")!.async("string")).toContain("Membrete de la Gobernación");
  });

  it("pone dos firmas lado a lado, las secciones después de la firma y omite el renglón de revisión si se pide", async () => {
    const cotizacion: CertificadoRedactado = {
      ...certificado,
      titulo: "SOLICITUD DE COTIZACIÓN",
      referencia: { etiqueta: "ASUNTO", texto: "Propuesta económica de computadores." },
      verbo: "",
      firmas: [
        { nombre: "[NOMBRE COMPLETO]", cargo: "Secretario(a) de Planeación Municipal", entidad: "Municipio de Mistrató" },
        { nombre: "[NOMBRE COMPLETO]", cargo: "Autoridad étnica", entidad: "[Resguardo]" },
      ],
      despuesDeFirma: [{ titulo: "ELEMENTOS REQUERIDOS", seccion: true, parrafos: [], tabla: null, notas: [], vinetas: ["Garantía mínima de [tres (3)] años."] }],
    };
    const bytes = await docxCertificado(cotizacion, "Proyecto", { revision: false });
    const textos = (await parrafosDocx(bytes)).map((p) => p.texto);
    expect(textos).toEqual(expect.arrayContaining(["SOLICITUD DE COTIZACIÓN", "ASUNTO: Propuesta económica de computadores.", "Autoridad étnica", "ELEMENTOS REQUERIDOS"]));
    expect(textos.indexOf("ELEMENTOS REQUERIDOS")).toBeGreaterThan(textos.indexOf("Autoridad étnica"));
    expect(textos.some((t) => t.startsWith("Proyectó"))).toBe(false);
    expect(textos).not.toContain("CERTIFICA");
  });

  it("separa los marcadores y reparte el ancho de las columnas sin pasarse", () => {
    expect(trozos("Decreto [número] del [fecha].")).toEqual([
      { texto: "Decreto ", marcador: false },
      { texto: "[número]", marcador: true },
      { texto: " del ", marcador: false },
      { texto: "[fecha]", marcador: true },
      { texto: ".", marcador: false },
    ]);
    expect(trozos("**4.1. Afectación.** [Describir]")).toEqual([
      { texto: "4.1. Afectación.", marcador: false, negrita: true },
      { texto: " ", marcador: false },
      { texto: "[Describir]", marcador: true },
    ]);
    const anchos = anchosColumnas({ columnas: ["Municipio", "Detalle largo"], filas: [["Apía", "x".repeat(70)]] });
    expect(anchos.reduce((s, a) => s + a, 0)).toBe(9404);
    expect(anchos[1]).toBeGreaterThan(anchos[0]);
  });
});

describe("libroAnexo", () => {
  it("escribe título, encabezado y filas, con los códigos largos como texto", () => {
    const bytes = libroAnexo({ titulo: "Anexo A", columnas: ["No.", "Código"], filas: [[1, "166045000123"]], avisos: [] });
    const hoja = XLSX.read(bytes, { type: "array" }).Sheets.Anexo;
    expect(XLSX.utils.sheet_to_json(hoja, { header: 1 })).toEqual([["Anexo A"], [], ["No.", "Código"], [1, "166045000123"]]);
    expect(hoja["!autofilter"]).toEqual({ ref: "A3:B4" });
  });
});

describe("herramientasAnexo", () => {
  const libro = () => {
    const l = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(l, XLSX.utils.aoa_to_sheet([["MUNICIPIO", "CODIGO_DANE", "SEDE"], ["APIA", 166045000123, "SE GUARNE"]]), "Hoja1");
    return new Uint8Array(XLSX.write(l, { type: "array", bookType: "xlsx" }));
  };
  const documentos = [{ id: "d1", nombre: "Seguimiento_UNGRD_Sedes.xlsx", storagePath: "p/s.xlsx" }] as DocumentoExpediente[];
  const opciones = { toolCallId: "1", messages: [], context: {} };

  it("rechaza encabezados que no existen, recuerda la definición que funcionó y lee el libro una vez", async () => {
    vi.mocked(descargarDocumento).mockReset().mockImplementation(async () => libro());
    const leer = lectorDeLibros(documentos);
    const { herramientas, definido } = herramientasAnexo(leer);
    const base = { titulo: "Anexo A", documento: "Seguimiento_UNGRD_Sedes", hoja: null, complemento: null, columnaParaLaEntidad: "Validación" };

    const mal = await herramientas.definirAnexo.execute!({ ...base, columnas: [{ titulo: "Sede", origen: "Nombre sede" }] }, opciones);
    expect(mal).toMatchObject({ error: expect.stringContaining("Nombre sede"), hojas: [{ encabezados: ["MUNICIPIO", "CODIGO_DANE", "SEDE"] }] });
    expect(definido()).toBeNull();

    const bien = await herramientas.definirAnexo.execute!({ ...base, columnas: [{ titulo: "Código", origen: "CODIGO_DANE" }, { titulo: "Sede", origen: "SEDE" }] }, opciones);
    expect(bien).toMatchObject({ ok: true, filas: 1, muestra: [[1, "166045000123", "SE GUARNE", null]] });
    expect(definido()?.columnas).toHaveLength(2);

    const armado = await anexoDelExpediente(definido()!, leer, async () => []);
    expect(armado).toMatchObject({ filas: 1, avisos: [] });
    expect(descargarDocumento).toHaveBeenCalledTimes(1);
  });
});

describe("herramientasTablas", () => {
  const libro = () => {
    const l = XLSX.utils.book_new();
    const filas = [["Notas del diagnóstico"], ["MUNICIPIO", "SEDE", "INDIGENAS"], ["Mistrató", "SE GETE", 20], ["MISTRATO", "SE CITABARA", 5], ["Apía", "SE GUARNE", 0]];
    XLSX.utils.book_append_sheet(l, XLSX.utils.aoa_to_sheet(filas), "Encuesta");
    return new Uint8Array(XLSX.write(l, { type: "array", bookType: "xlsx" }));
  };
  const documentos = [{ id: "d2", nombre: "Encuestas.xlsx", storagePath: "p/e.xlsx" }] as DocumentoExpediente[];
  const opciones = { toolCallId: "1", messages: [], context: {} };

  it("arma una tabla sobre un libro, filtrada por el ámbito, y la vuelve a armar para otro ámbito", async () => {
    vi.mocked(descargarDocumento).mockReset().mockImplementation(async () => libro());
    const leer = lectorDeLibros(documentos);
    const { herramientas, tablas } = herramientasTablas(leer, null);
    const spec = {
      origen: { documento: "Encuestas.xlsx", hoja: null },
      filtro: [{ columna: "MUNICIPIO", valores: ["{ambito}"] }],
      agruparPor: [],
      ordenarPor: ["SEDE"],
      columnas: [
        { titulo: "Sede", tipo: "valor" as const, columna: "SEDE", valores: null },
        { titulo: "Indígenas", tipo: "sumar" as const, columna: "INDIGENAS", valores: null },
      ],
      total: true,
    };
    const prueba = await herramientas.armarTabla.execute!({ ...spec, ambitoDePrueba: "Mistrató" }, opciones);
    expect(prueba).toMatchObject({ id: "T1", filas: [["SE CITABARA", "5"], ["SE GETE", "20"], ["Total", "25"]] });
    expect(tablas().T1).toEqual(spec);

    const sinAnexo = await herramientas.armarTabla.execute!({ ...spec, origen: null, ambitoDePrueba: null }, opciones);
    expect(sinAnexo).toEqual({ error: expect.stringContaining("no tiene anexo") });

    const otra = await armadorDeTablas(leer, null)(tablas().T1, "Apía");
    expect(otra).toMatchObject({ filas: [["SE GUARNE", "0"], ["Total", "0"]] });
  });
});
