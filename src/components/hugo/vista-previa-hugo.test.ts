import { describe, expect, it } from "vitest";
import { archivoDesdeUrlHugo, archivosHugoEnTexto, ultimoArchivoHugo } from "./vista-previa-hugo";

const UUID = "550e8400-e29b-41d4-a716-446655440000";
const PROYECTO = "123e4567-e89b-12d3-a456-426614174000";

describe("vista-previa-hugo", () => {
  it("reconoce enlaces personales y de proyecto a documentos de Hugo", () => {
    const pdf = archivoDesdeUrlHugo(`/api/documentos-hugo/personal/${UUID}-ficha-tecnica.pdf`);
    expect(pdf).toEqual({
      urlDescarga: `/api/documentos-hugo/personal/${UUID}-ficha-tecnica.pdf`,
      urlVista: `/api/documentos-hugo/personal/${UUID}-ficha-tecnica.pdf?vista=1`,
      nombre: "ficha-tecnica.pdf",
      formato: "pdf",
    });

    const docx = archivoDesdeUrlHugo(`https://app.aliadosoxi.co/api/documentos-hugo/${PROYECTO}/${UUID}-carta.docx`);
    expect(docx).toEqual({
      urlDescarga: `/api/documentos-hugo/${PROYECTO}/${UUID}-carta.docx`,
      urlVista: `/api/documentos-hugo/${PROYECTO}/${UUID}-carta.docx?vista=1`,
      nombre: "carta.docx",
      formato: "docx",
    });
  });

  it("reconoce una gráfica en PNG", () => {
    expect(archivoDesdeUrlHugo(`/api/documentos-hugo/${PROYECTO}/${UUID}-matricula.png`)).toMatchObject({ nombre: "matricula.png", formato: "png" });
  });

  it("ignora enlaces externos o rutas que no son documentos de Hugo", () => {
    expect(archivoDesdeUrlHugo("https://www.dnp.gov.co/archivo.pdf")).toBeNull();
    expect(archivoDesdeUrlHugo("/api/proyectos/123/documentos/456")).toBeNull();
    expect(archivoDesdeUrlHugo(`/api/documentos-hugo/personal/${UUID}-archivo.exe`)).toBeNull();
    expect(archivoDesdeUrlHugo(undefined)).toBeNull();
  });

  it("extrae documentos únicos y prefiere el PDF cuando el mismo documento salió en ambos formatos", () => {
    const texto = [
      "Listo el documento.",
      `[Descargar informe.pdf](/api/documentos-hugo/personal/${UUID}-informe.pdf)`,
      `[Descargar informe.docx](/api/documentos-hugo/personal/${UUID}-informe.docx)`,
      `[Descargar informe.pdf](/api/documentos-hugo/personal/${UUID}-informe.pdf)`,
    ].join("\n\n");

    expect(archivosHugoEnTexto(texto)).toHaveLength(2);
    expect(ultimoArchivoHugo(texto)?.formato).toBe("pdf");
  });

  it("elige el último archivo cuando son documentos distintos", () => {
    const otroUuid = "660e8400-e29b-41d4-a716-446655440000";
    const texto = [
      `[Descargar borrador.pdf](/api/documentos-hugo/personal/${UUID}-borrador.pdf)`,
      `[Descargar carta.docx](/api/documentos-hugo/personal/${otroUuid}-carta.docx)`,
    ].join("\n\n");

    expect(ultimoArchivoHugo(texto)?.nombre).toBe("carta.docx");
  });
});
