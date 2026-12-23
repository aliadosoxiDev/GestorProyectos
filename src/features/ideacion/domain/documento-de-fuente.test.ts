import { describe, expect, it } from "vitest";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { aplicarOperaciones } from "./edicion";
import { buscarDocumento, documentoDeFuente, fuentesSinArchivo, observacionSinArchivo, parecidos, textoSinArchivo } from "./documento-de-fuente";

// Como lo guarda un Mac o Drive: la «ó» en dos caracteres.
const ANEXO = "BORRADORES/1. Certificado de afectación/Anexo A. Relación de sedes.xlsx".normalize("NFD");
const nombres = [ANEXO, "Seguimiento_UNGRD_Sedes.xlsx", "A/Lista.xlsx", "B/Lista.xlsx"];

describe("buscarDocumento", () => {
  it("reconoce el nombre con otra forma de las tildes, sin carpeta o sin extensión", () => {
    for (const texto of [ANEXO.normalize("NFC"), "Anexo A. Relación de sedes.xlsx", "Anexo A. Relación de sedes"]) {
      expect(buscarDocumento(texto, nombres)).toBe(ANEXO);
    }
  });

  it("no escoge entre dos archivos con el mismo nombre", () => {
    expect(buscarDocumento("Lista.xlsx", nombres)).toBeNull();
    expect(buscarDocumento("A/Lista.xlsx", nombres)).toBe("A/Lista.xlsx");
  });
});

describe("documentoDeFuente", () => {
  it("saca el archivo del título cuando el documento es una descripción", () => {
    const fuente = { titulo: "Seguimiento UNGRD, archivo Seguimiento_UNGRD_Sedes.xlsx, hoja Hoja1", url: null, documento: "Seguimiento de sedes con concepto" };
    expect(documentoDeFuente(fuente, nombres)).toBe("Seguimiento_UNGRD_Sedes.xlsx");
    expect(documentoDeFuente({ ...fuente, titulo: "Encuestas por municipio" }, nombres)).toBeNull();
  });
});

describe("las fuentes al editar la ficha", () => {
  const fuente = { titulo: "Relación de sedes", aporta: "Matrícula de las 137 sedes verdes" };

  it("guarda el nombre del expediente y sugiere los parecidos cuando no existe", () => {
    const { perfil, rechazos } = aplicarOperaciones(
      perfilBase,
      [
        { operacion: "agregarFuente", ...fuente, url: null, documento: ANEXO.normalize("NFC") },
        { operacion: "agregarFuente", ...fuente, url: null, documento: "Anexo de la relación de sedes.pdf" },
      ],
      { urls: [], documentos: nombres },
    );
    expect(perfil.fuentes.at(-1)?.documento).toBe(ANEXO);
    expect(rechazos[0].motivo).toContain(ANEXO);
    expect(parecidos("Presupuesto general", nombres)).toEqual([]);
  });

  it("corregirFuente puede poner el archivo de una fuente que solo tenía una descripción", () => {
    const perfil = { ...perfilBase, fuentes: [{ ...fuente, url: null, documento: "Una descripción" }] };
    const corregir = (documento: string | null) =>
      aplicarOperaciones(perfil, [{ operacion: "corregirFuente", indice: 1, ...fuente, documento }], { urls: [], documentos: nombres });
    expect(corregir("Anexo A. Relación de sedes.xlsx").perfil.fuentes[0].documento).toBe(ANEXO);
    expect(corregir("Otro.pdf").rechazos).toHaveLength(1);
    expect(corregir(null).perfil.fuentes[0].documento).toBe("Una descripción");
  });
});

describe("fuentesSinArchivo", () => {
  const fuente = (titulo: string, documento: string | null, url: string | null = null) => ({ titulo, documento, url, aporta: "Un dato de la idea" });

  it("señala la que no se puede abrir, con su posición, y no las páginas, los archivos ni la tabla ZOMAC", () => {
    const sin = fuentesSinArchivo(
      [
        fuente("Seguimiento", "Seguimiento_UNGRD_Sedes.xlsx"),
        fuente("Resolución 05548 de 2026", "Por la cual se modifica el calendario escolar"),
        fuente("Plan de Desarrollo", null, "https://www.risaralda.gov.co/plan"),
        fuente("Decreto 1650 de 2017", "Tabla de municipios ZOMAC"),
        fuente("Relación de sedes del certificado", null),
      ],
      nombres,
    );
    expect(sin).toEqual([
      { fuente: 2, titulo: "Resolución 05548 de 2026" },
      { fuente: 5, titulo: "Relación de sedes del certificado" },
    ]);
    expect(textoSinArchivo(sin)).toContain("- [2] Resolución 05548 de 2026");
    const [observacion] = observacionSinArchivo(sin);
    expect(observacion).toMatchObject({ aspecto: "evidencia", severidad: "media", origen: "codigo" });
    expect(observacion.detalle).toContain("[5] Relación de sedes del certificado");
  });

  it("no dice nada si todas se pueden abrir", () => {
    expect(textoSinArchivo([])).toBeNull();
    expect(observacionSinArchivo([])).toEqual([]);
  });
});
