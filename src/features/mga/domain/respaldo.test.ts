import { describe, expect, it } from "vitest";
import { formasDeNumero, fragmentoTraeNumero, respaldoAlEditar } from "./respaldo";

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
  });

  it("al editar, una persona confirma y conserva la cita solo si el valor no cambió", () => {
    const cita = { documentoId: "d", versionId: "v", documento: "Matrícula.pdf", pagina: 2, fragmento: "387 estudiantes" };
    const dato = { valor: 387, respaldo: { tipo: "con_fuente" as const, cita }, actualizadoPor: null, actualizadoEn: "" };
    expect(respaldoAlEditar(dato, 387, "u1")).toEqual({ tipo: "confirmado", por: "u1", cita });
    expect(respaldoAlEditar(dato, 400, "u1")).toEqual({ tipo: "confirmado", por: "u1", cita: null });
  });
});
