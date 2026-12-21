import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { describe, expect, it } from "vitest";
import { esVersionObsoleta } from "./version-obsoleta";

describe("esVersionObsoleta", () => {
  it("reconoce la Server Action que el servidor ya no tiene", () => {
    expect(esVersionObsoleta(new UnrecognizedActionError('Server Action "40ab" was not found on the server.'))).toBe(true);
  });

  it("no confunde otros errores de la subida", () => {
    expect(esVersionObsoleta(new Error("Archivo no válido"))).toBe(false);
    expect(esVersionObsoleta(null)).toBe(false);
  });
});
