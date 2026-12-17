import { describe, expect, it } from "vitest";
import { encabezadosDe, MAX_TABLA, palabrasClave, tablasCon } from "./tablas";

const encuesta = `[Página 1]
# CONECTIVIDAD
Indicar por sede el nivel de velocidad de descarga de la conexión a Internet (baja, media o alta).

| Sede | Alta | Media | Baja | Nula |
| | | | | |
| | | | | |

[Página 2]
Indicar por sede el nivel de velocidad de descarga de la conexión a Internet (baja, media o alta).

| Sede | Alta | Media | Baja | Nula |
| Tres Esquinas | | | | X |
| Totui | | | X | |
| | | | | |

Relación de computador por alumno.

| 13 | # Computadores |
| # Estudiantes | 34 |`;

describe("tablasCon", () => {
  it("trae cada tabla que presenta el encabezado, con su página y sin filas vacías", () => {
    const tablas = tablasCon(encuesta, "Nivel de VELOCIDAD");
    expect(tablas).toHaveLength(2);
    expect(tablas[0]).toMatchObject({ pagina: 1, tabla: "| Sede | Alta | Media | Baja | Nula |" });
    expect(tablas[1].pagina).toBe(2);
    expect(tablas[1].titulo).toContain("nivel de velocidad");
    expect(tablas[1].tabla.split("\n")).toEqual(["| Sede | Alta | Media | Baja | Nula |", "| Tres Esquinas | | | | X |", "| Totui | | | X | |"]);
  });

  it("encuentra por el contenido de la tabla, sin tildes, y no repite el título de la tabla anterior", () => {
    expect(tablasCon(encuesta, "totui")).toHaveLength(1);
    const computadores = tablasCon(encuesta, "computadores estudiantes");
    expect(computadores).toHaveLength(1);
    expect(computadores[0].titulo).toBe("Relación de computador por alumno.");
    expect(tablasCon(encuesta, "relacion computador")).toHaveLength(1);
  });

  it("lee las filas de una hoja de cálculo y corta las tablas enormes", () => {
    const hoja = ["## Hoja: PORTATILES", "CÓDIGO | DESCRIPCIÓN | UMBRAL", "ETP-PT-17 | Portátil 14 pulgadas | 5300", ...Array.from({ length: 400 }, (_, i) => `FILA-${i} | relleno de la fila número ${i} | 0`)].join("\n");
    const [tabla] = tablasCon(hoja, "ETP-PT-17");
    expect(tabla.titulo).toBe("## Hoja: PORTATILES");
    expect(tabla.tabla.length).toBeLessThanOrEqual(MAX_TABLA + 100);
    expect(tabla.tabla).toMatch(/\[Tabla cortada: faltan \d+ filas\. Pide solo las que necesitas con filas\.\]$/);
    expect(tabla.tabla.split("\n")[0]).toBe("CÓDIGO | DESCRIPCIÓN | UMBRAL");
  });

  it("con filas deja el encabezado y las filas que contienen esas palabras", () => {
    const hoja = [
      "## Hoja: Sheet1",
      "MUNICIPIO | SEDE | VEL_4P | TEC_4P",
      "LA VIRGINIA | SE MANUELITA SAENZ | 100 | Radio",
      "GUÁTICA | SE LA MANUELITA | 20 | Radio",
      "LA VIRGINIA | SE ALFONSO LOPEZ | 250 | Fibra Óptica",
    ].join("\n");
    expect(tablasCon(hoja, "VEL_4P", "La Virginia")[0].tabla.split("\n")).toEqual([
      "MUNICIPIO | SEDE | VEL_4P | TEC_4P",
      "LA VIRGINIA | SE MANUELITA SAENZ | 100 | Radio",
      "LA VIRGINIA | SE ALFONSO LOPEZ | 250 | Fibra Óptica",
    ]);
    expect(tablasCon(hoja, "VEL_4P", "Santuario")).toEqual([]);
  });

  it("exige todas las palabras y no trae nada con una consulta vacía", () => {
    expect(tablasCon(encuesta, "velocidad satelital")).toEqual([]);
    expect(palabrasClave("de la con")).toEqual([]);
    expect(tablasCon(encuesta, "de la")).toEqual([]);
  });

  it("cuenta las tablas y da la primera fila de cada una, sin repetir", () => {
    expect(encabezadosDe(encuesta)).toEqual({
      tablas: 3,
      encabezados: ["| Sede | Alta | Media | Baja | Nula |", "| 13 | # Computadores |"],
    });
    expect(encabezadosDe("Sin tablas aquí.")).toEqual({ tablas: 0, encabezados: [] });
  });
});
