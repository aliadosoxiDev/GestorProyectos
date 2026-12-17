import { describe, expect, it } from "vitest";
import { esDeSistema } from "./archivos-ignorados";

describe("esDeSistema", () => {
  it("omite archivos de sistema e instructivos de carpeta", () => {
    for (const nombre of [".DS_Store", "~$Presupuesto.xlsx", "Thumbs.db", "desktop.ini", "LEER.txt", "leer (2).txt", "README.md", "Leeme.txt"]) {
      expect(esDeSistema(nombre), nombre).toBe(true);
    }
  });

  it("conserva los documentos del proyecto", () => {
    for (const nombre of ["Ficha MGA.pdf", "Leer antes de firmar.pdf", "LEER.pdf", "notas.txt"]) {
      expect(esDeSistema(nombre), nombre).toBe(false);
    }
  });
});
