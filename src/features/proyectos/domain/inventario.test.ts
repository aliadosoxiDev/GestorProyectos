import { describe, expect, it } from "vitest";
import { textoInventario, type DocumentoInventario } from "./inventario";

const ficha = (categoria: string, resumen: string, municipios: string[] = []) => ({ categoria, resumen, municipios, modelo: "m", muestra: false });
const doc = (nombre: string, extra: Partial<DocumentoInventario["texto"]> = {}): DocumentoInventario => ({
  nombre, texto: { estado: "texto", paginas: 3, ficha: null, ...extra },
});

describe("inventario del expediente", () => {
  it("agrupa por categoría con el resumen y los municipios de la ficha", () => {
    const texto = textoInventario([
      doc("MGA proyecto.pdf", { ficha: ficha("Documentos técnicos", "Formulación MGA del diplomado", ["Apía"]) }),
      doc("Decreto.pdf"),
    ]);
    expect(texto).toContain("=== EXPEDIENTE (2 documentos) ===");
    expect(texto).toContain("Documentos técnicos (1):\n- MGA proyecto.pdf, 3 págs.: Formulación MGA del diplomado. Municipios: Apía.");
    expect(texto).toContain("Documentos jurídicos (1):\n- Decreto.pdf, 3 págs.");
    expect(texto.indexOf("Documentos técnicos")).toBeLessThan(texto.indexOf("Documentos jurídicos"));
  });

  it("resume en una línea los archivos que solo cambian al final del nombre", () => {
    const municipios = ["APÍA", "BELEN DE UMBRÍA", "LA CELIA", "LA VIRGINIA"];
    const texto = textoInventario(municipios.map((m, i) =>
      doc(`ENCUESTA DIAGNÓSTICA_F - ${m}.docx`, i === 0 ? { ficha: ficha("Diagnósticos y encuestas", "Encuesta a docentes") } : { estado: i === 3 ? "vacio" : "texto" })));
    expect(texto).toContain("Diagnósticos y encuestas (4):\n- ENCUESTA DIAGNÓSTICA_F - […].docx, 4 archivos, 1 sin texto legible. Variantes: APÍA, BELEN DE UMBRÍA, LA CELIA, LA VIRGINIA. Por ejemplo APÍA: Encuesta a docentes.");
    expect(texto.match(/^- /gm)).toHaveLength(1);
  });

  it("no agrupa títulos largos que solo comparten una fecha ni series de dos", () => {
    const texto = textoInventario([
      doc("10.08.2026 - DECRETO CALAMIDAD PUBLICA DEL MUNICIPIO DE APÍA.pdf"),
      doc("10.08.2026 - RESOLUCIÓN DE APERTURA DEL PROCESO DE CONTRATACIÓN.pdf"),
      doc("10.08.2026 - ACUERDO DEL CONCEJO MUNICIPAL SOBRE VIGENCIAS FUTURAS.pdf"),
      doc("Acta - 1.pdf"), doc("Acta - 2.pdf"),
    ]);
    expect(texto.match(/^- /gm)).toHaveLength(5);
  });

  it("avisa cuando el texto aún no se extrae", () => {
    expect(textoInventario([{ nombre: "Foto.jpg", texto: null }])).toContain("- Foto.jpg, texto pendiente");
  });
});
