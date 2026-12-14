import { describe, expect, it } from "vitest";
import type { TrabajoMensaje } from "@/db/schema";
import { anexarHallazgos, depurarHallazgos, MAX_HALLAZGOS, SECCION_HALLAZGOS_HILO } from "./hallazgos-hilo";

const paginas: TrabajoMensaje["paginas"] = [
  { url: "https://terridata.dnp.gov.co/mocoa/", titulo: "TerriData Mocoa" },
  { url: "https://www.mineducacion.gov.co/matricula.pdf", titulo: null },
];

describe("depurarHallazgos", () => {
  it("deja solo los datos con una página consultada en el turno, sin repetir", () => {
    const depurados = depurarHallazgos(
      [
        { dato: "Mocoa tiene 45.000 habitantes según el DANE.", url: "https://terridata.dnp.gov.co/mocoa#poblacion" },
        { dato: "Mocoa tiene 45.000 habitantes según el DANE.", url: "https://terridata.dnp.gov.co/mocoa" },
        { dato: "La matrícula rural cayó 12 % en 2025.", url: "https://inventada.gov.co/x" },
        { dato: "null", url: "https://terridata.dnp.gov.co/mocoa/" },
        { dato: "Sin URL pero con un dato largo.", url: null },
      ],
      paginas,
    );
    expect(depurados).toEqual([
      { dato: "Mocoa tiene 45.000 habitantes según el DANE.", url: "https://terridata.dnp.gov.co/mocoa#poblacion" },
    ]);
  });

  it("no pasa del tope", () => {
    const muchos = Array.from({ length: 12 }, (_, n) => ({ dato: `Dato número ${n} con fuente oficial.`, url: paginas[0].url }));
    expect(depurarHallazgos(muchos, paginas)).toHaveLength(MAX_HALLAZGOS);
  });

  it("devuelve vacío si no es una lista", () => expect(depurarHallazgos(null, paginas)).toEqual([]));
});

describe("anexarHallazgos", () => {
  const hallazgo = { dato: "Mocoa tiene 45.000 habitantes.", url: "https://terridata.dnp.gov.co/mocoa/" };

  it("crea la sección al final del informe", () => {
    expect(anexarHallazgos("## Población\n- Algo. Fuente: https://a.gov.co", [hallazgo])).toBe(
      `## Población\n- Algo. Fuente: https://a.gov.co\n\n${SECCION_HALLAZGOS_HILO}\n- Mocoa tiene 45.000 habitantes. Fuente: https://terridata.dnp.gov.co/mocoa/`,
    );
  });

  it("arma el informe si no había investigación", () => {
    expect(anexarHallazgos(null, [hallazgo])).toBe(
      `${SECCION_HALLAZGOS_HILO}\n- Mocoa tiene 45.000 habitantes. Fuente: https://terridata.dnp.gov.co/mocoa/`,
    );
  });

  it("suma a la sección que ya existe, antes de la siguiente, sin repetir líneas", () => {
    const informe = `## Población\n- A. Fuente: https://a.gov.co\n\n${SECCION_HALLAZGOS_HILO}\n- B. Fuente: https://b.gov.co\n\n## Sin confirmar\n- C`;
    const nuevo = { dato: "D.", url: "https://d.gov.co" };
    expect(anexarHallazgos(informe, [{ dato: "B.", url: "https://b.gov.co" }, nuevo])).toBe(
      `## Población\n- A. Fuente: https://a.gov.co\n\n${SECCION_HALLAZGOS_HILO}\n- B. Fuente: https://b.gov.co\n- D. Fuente: https://d.gov.co\n\n## Sin confirmar\n- C`,
    );
  });

  it("deja el informe igual si no hay nada nuevo", () => {
    expect(anexarHallazgos("## X\n- Y", [])).toBe("## X\n- Y");
    expect(anexarHallazgos(null, [])).toBeNull();
  });
});
