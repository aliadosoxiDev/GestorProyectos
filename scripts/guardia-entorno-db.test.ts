import { describe, expect, it } from "vitest";
import { validarOperacion } from "./guardia-entorno-db";

describe("validarOperacion", () => {
  it("permite comandos genéricos en desarrollo y staging", () => {
    expect(validarOperacion({ destino: "no-produccion", entorno: "development", confirmacion: undefined })).toBeNull();
    expect(validarOperacion({ destino: "no-produccion", entorno: "staging", confirmacion: undefined })).toBeNull();
  });

  it("exige DB_ENVIRONMENT válido", () => {
    expect(validarOperacion({ destino: "no-produccion", entorno: undefined, confirmacion: undefined })).toMatch(
      /DB_ENVIRONMENT/,
    );
    expect(validarOperacion({ destino: "no-produccion", entorno: "prod", confirmacion: undefined })).toMatch(
      /DB_ENVIRONMENT/,
    );
  });

  it("rechaza un destino desconocido", () => {
    expect(validarOperacion({ destino: "otro", entorno: "development", confirmacion: undefined })).toMatch(/Destino/);
  });

  it("un comando genérico nunca toca producción", () => {
    expect(validarOperacion({ destino: "no-produccion", entorno: "production", confirmacion: "si" })).toMatch(
      /:prod/,
    );
  });

  it("un comando :prod solo acepta un archivo de producción", () => {
    expect(validarOperacion({ destino: "produccion", entorno: "development", confirmacion: "si" })).toMatch(
      /DB_ENVIRONMENT=development/,
    );
  });

  it("un comando :prod exige confirmación explícita", () => {
    expect(validarOperacion({ destino: "produccion", entorno: "production", confirmacion: undefined })).toMatch(
      /CONFIRMAR_PRODUCCION/,
    );
    expect(validarOperacion({ destino: "produccion", entorno: "production", confirmacion: "si" })).toBeNull();
  });
});
