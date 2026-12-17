import { describe, expect, it } from "vitest";
import type { BloqueDocumento, DocumentoTecnico } from "@/db/schema";
import { normalizarFuente, revisarFuentes } from "./fuentes";

const tabla = (titulo: string, fuente: string): BloqueDocumento => ({ tipo: "tabla", titulo, columnas: ["A", "B"], filas: [["1", "2"]], fuente });

const documento = (...capitulos: { id: string; bloques?: BloqueDocumento[]; apartado?: BloqueDocumento[] }[]): DocumentoTecnico => ({
  nombreCorto: "Corto",
  duracionMeses: 8,
  arbolProblemas: null,
  arbolObjetivos: null,
  vacios: [],
  capitulos: capitulos.map((c) => ({
    id: c.id,
    bloques: c.bloques ?? [],
    apartados: c.apartado ? [{ nivel: 2, titulo: "Apartado", bloques: c.apartado }] : [],
  })),
});

const CONOCIDAS = ["Certificado de matrícula 2026.pdf", "https://www.dane.gov.co/censo", "MGA"];

describe("normalizarFuente", () => {
  it("compara sin tildes, mayúsculas, extensión ni puntuación", () => {
    expect(normalizarFuente("Certificado de Matrícula 2026.PDF")).toBe("certificado de matricula 2026");
  });
});

describe("revisarFuentes", () => {
  it("acepta el documento del expediente, la URL de la idea y la elaboración propia", () => {
    const doc = documento({
      id: "poblacion",
      bloques: [
        tabla("Matrícula", "Certificado de matrícula 2026"),
        tabla("Población", "DANE, https://www.dane.gov.co/censo"),
        tabla("Resumen", "Elaboración propia con base en el expediente"),
      ],
    });
    expect(revisarFuentes(doc, CONOCIDAS)).toEqual([]);
  });

  it("acepta una fuente que nombra varios documentos si alguno es conocido", () => {
    const doc = documento({ id: "diagnostico", bloques: [tabla("Sedes", "Certificado de matrícula 2026 y visita de campo")] });
    expect(revisarFuentes(doc, CONOCIDAS)).toEqual([]);
  });

  it("observa la fuente inventada o genérica, también dentro de un apartado", () => {
    const doc = documento(
      { id: "diagnostico", apartado: [tabla("Cobertura", "Secretaría de Educación")] },
      { id: "presupuesto", bloques: [tabla("Costos", "Cotizaciones del mercado")] },
    );
    const obs = revisarFuentes(doc, CONOCIDAS);
    expect(obs.map((o) => [o.capitulo, o.severidad])).toEqual([
      ["diagnostico", "media"],
      ["presupuesto", "media"],
    ]);
    expect(obs[0].detalle).toContain('"Secretaría de Educación"');
  });

  it("no da por buena una fuente por contener un nombre corto como MGA", () => {
    const doc = documento({ id: "cadena", bloques: [tabla("Productos", "Catálogo de productos de la MGA")] });
    expect(revisarFuentes(doc, CONOCIDAS)).toHaveLength(1);
  });

  it("no compara pedazos de palabra", () => {
    const doc = documento({ id: "cadena", bloques: [tabla("Productos", "Recertificado de matrícula 2026")] });
    expect(revisarFuentes(doc, ["Certificado de matrícula 2026"])).toHaveLength(1);
  });

  it("observa la tabla sin fuente, aunque el PDF la imprima como elaboración propia", () => {
    const obs = revisarFuentes(documento({ id: "poblacion", bloques: [tabla("Población", "  ")] }), CONOCIDAS);
    expect(obs).toHaveLength(1);
    expect(obs[0].detalle).toBe('La tabla "Población" no dice de dónde salen sus datos.');
  });

  it("anota una sola vez la misma fuente en un capítulo", () => {
    const doc = documento({ id: "riesgos", bloques: [tabla("Riesgos", "Matriz propia"), tabla("Mitigación", "Matriz propia")] });
    expect(revisarFuentes(doc, CONOCIDAS)).toHaveLength(1);
  });
});
