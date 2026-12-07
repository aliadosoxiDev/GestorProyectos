import { describe, expect, it } from "vitest";
import type { ClasificacionSugerida } from "@/db/schema";
import { DATOS_VACIOS } from "@/features/proyectos/components/asistente/formulario";
import { completarConIdea } from "./clasificacion-sugerida";

const sugerida: ClasificacionSugerida = {
  modalidad: "oxi_reconstruccion",
  lineaInversion: "educacion",
  tipoIntervencion: "dotacion",
  tipologia: "educacion_computo_tic",
  fase: "factibilidad",
  justificacion: "Dotación TIC en sedes afectadas.",
};

describe("completarConIdea", () => {
  it("llena los campos vacíos con la clasificación de la idea", () => {
    const { datos, completados } = completarConIdea(DATOS_VACIOS, sugerida);
    expect(datos).toMatchObject({
      modalidad: "oxi_reconstruccion",
      lineaInversion: "educacion",
      tipoIntervencion: "dotacion",
      tipologia: "educacion_computo_tic",
      fase: "factibilidad",
    });
    expect(completados).toHaveLength(5);
  });

  it("respeta lo que ya eligió el equipo", () => {
    const { datos, completados } = completarConIdea({ ...DATOS_VACIOS, modalidad: "oxi_tradicional", fase: "prefactibilidad" }, sugerida);
    expect(datos.modalidad).toBe("oxi_tradicional");
    expect(datos.fase).toBe("prefactibilidad");
    expect(completados).not.toContain("modalidad");
  });

  it("no pone una tipología de otra línea que la elegida", () => {
    const { datos } = completarConIdea({ ...DATOS_VACIOS, lineaInversion: "agua_saneamiento" }, sugerida);
    expect(datos.lineaInversion).toBe("agua_saneamiento");
    expect(datos.tipologia).toBe("");
  });

  it("ignora una tipología que no existe en el catálogo", () => {
    const { datos } = completarConIdea(DATOS_VACIOS, { ...sugerida, tipologia: "inventada" });
    expect(datos.tipologia).toBe("");
  });
});
