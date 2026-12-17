import { describe, expect, it } from "vitest";
import { citaDe, fuenteDeDocumento } from "./fuente";

describe("fuente de los criterios", () => {
  it("distingue las observaciones de los proyectos", () => {
    expect(fuenteDeDocumento({ categoria: "observaciones" })).toBe("observaciones");
    expect(fuenteDeDocumento({ categoria: "aprobados" })).toBe("proyecto");
    expect(fuenteDeDocumento({ categoria: "diagnosticos" })).toBe("proyecto");
    expect(fuenteDeDocumento({})).toBe("proyecto");
  });

  it("cita con el BPIN cuando lo hay", () => {
    expect(citaDe({ titulo: "CDI Arca de los Sueños, Segovia", bpin: "20260214000020" }, "proyecto")).toBe(
      "BPIN 20260214000020, CDI Arca de los Sueños, Segovia",
    );
    expect(citaDe({ titulo: "Observaciones MinEducación" }, "observaciones")).toBe("observaciones, Observaciones MinEducación");
  });
});
