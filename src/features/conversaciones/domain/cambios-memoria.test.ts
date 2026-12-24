import { describe, expect, it } from "vitest";
import { aplicarAcortes, aplicarTurno, numerarLineas } from "./cambios-memoria";

const MEMORIA = "**Alcance**\nSon 137 sedes de 12 municipios\n\n**Pendientes**\n- Pedir los 862 códigos por escrito\n- Confirmar acceso";
const TURNO = "Decidimos usar la Región 8. Los códigos ya llegaron por escrito.";

it("numera las líneas con texto y separa los títulos", () => {
  expect(numerarLineas(MEMORIA).slice(0, 3)).toEqual([
    { linea: 1, titulo: "**Alcance**" },
    { linea: 2, texto: "Son 137 sedes de 12 municipios", caracteres: 30 },
    { linea: 3, titulo: "**Pendientes**" },
  ]);
  expect(numerarLineas("")).toEqual([]);
});

describe("aplicarTurno", () => {
  it("agrega, reemplaza y quita sin tocar lo demás", () => {
    expect(
      aplicarTurno(MEMORIA, [
        { cita: "decidimos usar la region 8", accion: "agregar", linea: 2, texto: "Región 8" },
        { cita: "códigos ya llegaron por escrito", accion: "quitar", linea: 4, texto: "" },
        { cita: "Los códigos ya llegaron", accion: "reemplazar", linea: 5, texto: "- Acceso confirmado" },
      ], TURNO),
    ).toBe("**Alcance**\nSon 137 sedes de 12 municipios\nRegión 8\n\n**Pendientes**\n- Acceso confirmado");
  });

  it("ignora lo que no se apoya en una frase del turno", () => {
    const cambio = { accion: "quitar" as const, linea: 2, texto: "" };
    expect(aplicarTurno(MEMORIA, [{ ...cambio, cita: "ya no hay sedes" }, { ...cambio, cita: "por escrito" }, { ...cambio, cita: "" }], TURNO)).toBe(MEMORIA);
  });

  it("no cambia títulos y los quita solo si su sección queda vacía", () => {
    const cita = "códigos ya llegaron por escrito";
    expect(aplicarTurno(MEMORIA, [{ cita, accion: "quitar", linea: 3, texto: "" }], TURNO)).toBe(MEMORIA);
    expect(aplicarTurno(MEMORIA, [4, 5].map((linea) => ({ cita, accion: "quitar" as const, linea, texto: "" })), TURNO)).toBe("**Alcance**\nSon 137 sedes de 12 municipios");
  });

  it("agrega al final cuando la línea no existe o la memoria está vacía", () => {
    const cambio = { cita: "Decidimos usar la Región 8", accion: "agregar" as const, linea: 99, texto: "Región 8" };
    expect(aplicarTurno(MEMORIA, [cambio], TURNO)).toBe(`${MEMORIA}\n\nRegión 8`);
    expect(aplicarTurno("", [cambio], TURNO)).toBe("Región 8");
  });
});

describe("aplicarAcortes", () => {
  it("abrevia solo si la línea queda más corta y con las mismas cifras", () => {
    const con = (texto: string) => aplicarAcortes(MEMORIA, { abreviar: [{ linea: 2, texto }], quitar: [] }, 0);
    expect(con("137 sedes, 12 municipios")).toContain("**Alcance**\n137 sedes, 12 municipios\n");
    expect(con("137 sedes")).toBe(MEMORIA);
    expect(con("138 sedes, 12 municipios")).toBe(MEMORIA);
    expect(con("Son 137 sedes de los 12 municipios del proyecto")).toBe(MEMORIA);
  });

  it("deja de quitar líneas apenas cabe", () => {
    const corto = aplicarAcortes(MEMORIA, { abreviar: [], quitar: [5, 4, 2] }, MEMORIA.length - 5);
    expect(corto).toBe(MEMORIA.replace("\n- Confirmar acceso", ""));
  });

  it("no toca las líneas que acaban de entrar", () => {
    const nuevas = new Set(["Son 137 sedes de 12 municipios"]);
    expect(aplicarAcortes(MEMORIA, { abreviar: [{ linea: 2, texto: "137 sedes, 12" }], quitar: [2] }, 0, nuevas)).toBe(MEMORIA);
    expect(numerarLineas(MEMORIA, nuevas).map((l) => l.linea)).toEqual([1, 3, 4, 5]);
  });
});
