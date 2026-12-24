import { describe, expect, it } from "vitest";
import { momentoDelProyecto, motivoDeEspera } from "./momentos";

describe("momentoDelProyecto", () => {
  it("sigue las etapas y distingue el documento aprobado", () => {
    expect(momentoDelProyecto("ideacion", false)).toBe("ideacion");
    expect(momentoDelProyecto("en_revision", false)).toBe("estructuracion");
    expect(momentoDelProyecto("en_formulacion", false)).toBe("formulacion");
    expect(momentoDelProyecto("en_formulacion", true)).toBe("documento_aprobado");
    expect(momentoDelProyecto("listo", false)).toBe("documento_aprobado");
  });
});

describe("motivoDeEspera", () => {
  it("explica la espera hasta que llega el momento", () => {
    expect(motivoDeEspera("mga", "estructuracion")).toContain("Formulación");
    expect(motivoDeEspera("mga", "formulacion")).toBeNull();
    expect(motivoDeEspera("sectoriales", "ideacion")).toBeNull();
  });
});
