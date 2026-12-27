import { describe, expect, it } from "vitest";
import { citaDesdeFuente, coincidencias, extractoConNumero, formasDeNumero, fragmentoTraeNumero, palabrasClave, respaldoAlEditar } from "./respaldo";

describe("respaldo de una cifra", () => {
  it("reconoce las formas usuales de un número", () => {
    expect(formasDeNumero(12345)).toEqual(["12345", "12.345", "12 345", "12,345"]);
    expect(formasDeNumero(387)).toEqual(["387"]);
    expect(formasDeNumero(12.5)).toEqual(["12,5", "12.5"]);
  });

  it("el número va suelto, no dentro de otro", () => {
    expect(fragmentoTraeNumero("La matrícula 2026 es de 387 estudiantes.", 387)).toBe(true);
    expect(fragmentoTraeNumero("Atiende a 1.387 estudiantes", 387)).toBe(false);
    expect(fragmentoTraeNumero("Son 3870 personas", 387)).toBe(false);
    expect(fragmentoTraeNumero("Una población de 12.345 habitantes.", 12345)).toBe(true);
    expect(fragmentoTraeNumero("Total: 387.", 387)).toBe(true);
    expect(fragmentoTraeNumero("Valor $532.000.000,00", 532_000_000)).toBe(true);
    expect(fragmentoTraeNumero("Mide 387,05 metros", 387)).toBe(false);
    expect(fragmentoTraeNumero("Son 387.000 personas", 387)).toBe(false);
  });

  it("al editar, una persona confirma y conserva la cita solo si el valor no cambió", () => {
    const cita = { documentoId: "d", versionId: "v", documento: "Matrícula.pdf", pagina: 2, fragmento: "387 estudiantes" };
    const dato = { valor: 387, respaldo: { tipo: "con_fuente" as const, cita }, actualizadoPor: null, actualizadoEn: "" };
    expect(respaldoAlEditar(dato, 387, "u1")).toEqual({ tipo: "confirmado", por: "u1", cita });
    expect(respaldoAlEditar(dato, 400, "u1")).toEqual({ tipo: "confirmado", por: "u1", cita: null });
  });
});

describe("extractoConNumero", () => {
  it("corta en espacios alrededor del número y junta los espacios", () => {
    const texto = `${"Lorem ipsum ".repeat(30)}La sede tiene\n387 estudiantes matriculados en 2026. ${"Dolor sit amet ".repeat(30)}`;
    const extracto = extractoConNumero(texto, 387, 40)!;
    expect(extracto).toContain("La sede tiene 387 estudiantes");
    expect(extracto.startsWith(" ")).toBe(false);
    expect(extracto.length).toBeLessThan(100);
    expect(extractoConNumero("Son 1.387 personas", 387)).toBeNull();
  });

  it("ordena por las palabras clave sin tildes", () => {
    const palabras = palabrasClave(["la población objetivo", "Estudiantes de primaria"]);
    expect(palabras).toEqual(["poblacion", "objetivo", "estudiantes", "primaria"]);
    expect(coincidencias("La POBLACIÓN de estudiantes", palabras)).toBe(2);
  });
});

describe("citaDesdeFuente", () => {
  const fragmento = (documento: string, texto: string, pagina = 1) => ({ versionId: `v-${documento}`, documentoId: `d-${documento}`, documento, pagina, texto });
  const fragmentos = [
    fragmento("Certificación de matrícula.pdf", "Encabezado de la certificación."),
    fragmento("Certificación de matrícula.pdf", "La institución tiene 387 estudiantes matriculados.", 2),
    fragmento("Acta de reunión.pdf", "Asistieron 387 personas."),
  ];

  it("cita el documento que nombra la fuente cuando trae el número", () => {
    expect(citaDesdeFuente("Certificación de matrícula, Secretaría de Educación", 387, fragmentos)).toEqual({
      documentoId: "d-Certificación de matrícula.pdf",
      versionId: "v-Certificación de matrícula.pdf",
      documento: "Certificación de matrícula.pdf",
      pagina: 2,
      fragmento: "La institución tiene 387 estudiantes matriculados.",
    });
  });

  it("sin documento nombrado, con el número en otro lado o con dos documentos, no hay cita", () => {
    expect(citaDesdeFuente("SIMAT 2026", 387, fragmentos)).toBeNull();
    expect(citaDesdeFuente("Certificación de matrícula", 400, fragmentos)).toBeNull();
    expect(citaDesdeFuente("Certificación de matrícula y Acta de reunión", 387, fragmentos)).toBeNull();
    expect(citaDesdeFuente(null, 387, fragmentos)).toBeNull();
  });
});
