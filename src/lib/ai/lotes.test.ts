import { expect, it } from "vitest";
import { bloques, dividirEnLotes, sintetizarTexto, validarSeleccion } from "./lotes";

it("cubre cada carácter una sola vez, incluso cuando un documento ocupa varios lotes", () => {
  const texto = "a".repeat(179999) + "X" + "b".repeat(180002) + "fin";
  const lotes = dividirEnLotes([
    { versionId: "s", longitud: 800, limite: 800 },
    { versionId: "l", longitud: texto.length, limite: 5000 },
  ]);
  expect(lotes).toHaveLength(3);
  expect(lotes.flat().every((s) => s.versionId === "l")).toBe(true);
  expect(lotes.flatMap((l) => l.flatMap((s) => bloques(texto, s))).map((b) => b.texto).join("")).toBe(texto);
  const { hallazgos: seleccion } = validarSeleccion(lotes[2], [{ segmento: 0, evidencias: [{ codigo: "R1", bloque: 0 }] }], new Set(["R1"]));
  expect(seleccion).toEqual([{ versionId: "l", desde: 360000, codigo: "R1" }]);
  expect(sintetizarTexto(texto, 5000, seleccion)).toContain("fin");
});

it("no mezcla soportes y descarta sin fallar lo que no corresponde al lote o al catálogo", () => {
  const lote = [{ versionId: "v1", inicio: 0, fin: 1000 }, { versionId: "v2", inicio: 0, fin: 1000 }];
  const vacio = { segmento: 0, evidencias: [] };
  const validar = (bloque: number, codigo: string) => validarSeleccion(lote, [
    { segmento: 1, evidencias: [{ codigo, bloque }] }, vacio,
  ], new Set(["R1"]));
  expect(validar(0, "R1")).toEqual({ hallazgos: [{ versionId: "v2", desde: 0, codigo: "R1" }], descartadas: 0, sinRespuesta: 0 });
  expect(validar(1, "R1")).toEqual({ hallazgos: [], descartadas: 1, sinRespuesta: 0 });
  expect(validar(0, "R2")).toEqual({ hallazgos: [], descartadas: 1, sinRespuesta: 0 });
  expect(validarSeleccion(lote, [vacio], new Set())).toEqual({ hallazgos: [], descartadas: 0, sinRespuesta: 1 });
  const repetido = validarSeleccion(lote, [vacio, { segmento: 0, evidencias: [{ codigo: "R1", bloque: 0 }] }, { segmento: 7, evidencias: [{ codigo: "R1", bloque: 0 }] }], new Set(["R1"]));
  expect(repetido).toEqual({ hallazgos: [], descartadas: 2, sinRespuesta: 1 });
});

it("limita los lotes de muchos archivos pequeños", () => {
  const lotes = dividirEnLotes(Array.from({ length: 222 }, (_, i) => ({ versionId: String(i), longitud: 2500, limite: 1500 })));
  expect(lotes).toHaveLength(10);
  expect(lotes.every((l) => l.length <= 24)).toBe(true);
  expect(lotes.flat()).toHaveLength(222);
});
