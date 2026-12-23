import { describe, expect, it } from "vitest";
import { calculosDeLlamadas, calculosVigentes, MAX_CALCULOS, sumarCalculos } from "./calculos";
import { cotejarCifras } from "./cotejo-cifras";

const expediente = [{ nombre: "Matriz.xlsx", versionId: "v1" }, { nombre: "Otro.xlsx", versionId: "v2" }];
const suma = {
  toolName: "calcularTablasExpediente",
  input: { documentos: "Matriz", encabezado: "Matrícula", sumar: ["MATRICULA"] },
  output: { documentos: [{ documento: "Matriz.xlsx", tablas: [{ pagina: 45, filas: 137, sumas: { MATRICULA: { total: 14995 } } }] }] },
};

describe("calculosDeLlamadas", () => {
  it("guarda la operación, los documentos con su versión y las cifras, sin las páginas", () => {
    const calculos = calculosDeLlamadas([suma, { toolName: "leerTablasExpediente", output: { filas: 777 } }], expediente);
    expect(calculos).toEqual([
      { herramienta: "calcularTablasExpediente", operacion: JSON.stringify(suma.input), documentos: ["Matriz.xlsx"], versiones: ["v1"], cifras: ["137", "14995"] },
    ]);
  });

  it("escribe las cuentas de la calculadora y toma los documentos de un cruce", () => {
    const [cuenta, cruce] = calculosDeLlamadas(
      [
        { toolName: "calcular", input: { expresiones: [{ etiqueta: "total", expresion: "100 + 50" }] }, output: { resultados: [{ valor: 150 }] } },
        { toolName: "cruzarTablasExpediente", input: {}, output: { documentosA: ["Matriz.xlsx"], documentosB: ["Otro.xlsx"], cruzan: 137 } },
      ],
      expediente,
    );
    expect(cuenta).toMatchObject({ operacion: "total = 100 + 50", documentos: [], versiones: [] });
    expect(cruce).toMatchObject({ documentos: ["Matriz.xlsx", "Otro.xlsx"], versiones: ["v1", "v2"] });
  });

  it("respalda en el cotejo una cifra que no está escrita, y dice cómo se calculó", () => {
    const citada = [{ campo: "resumen", cifra: "14.995", fuentes: [{ fuente: 1, documento: "Matriz.xlsx" }], frase: "14.995 estudiantes" }];
    const [conCalculo] = cotejarCifras(citada, () => "Sede | Matrícula", calculosDeLlamadas([suma], expediente));
    expect(conCalculo.encontrada).toBe(true);
    expect(conCalculo.contexto).toContain("sobre Matriz.xlsx");
    expect(conCalculo.contexto).toContain("MATRICULA");
    expect(cotejarCifras(citada, () => "Sede | Matrícula")[0].encontrada).toBe(false);
  });
});

describe("cifras de ejecutarCodigo", () => {
  const correr = (codigo: string, output: object) =>
    calculosDeLlamadas([{ toolName: "ejecutarCodigo", input: { proposito: "matrícula", codigo }, output: { documentos: [{ documento: "Matriz.xlsx" }], ...output } }], expediente);

  it("respalda lo que el script calculó, con su documento", () => {
    const [c] = correr("print(df.x.sum())", { salida: "Total: 14,995\nmediana 14.5\nficha D0730 del 2026-12-23, DANE 166400000401\n" });
    expect(c).toMatchObject({ herramienta: "ejecutarCodigo", documentos: ["Matriz.xlsx"], versiones: ["v1"], cifras: ["14995", "14.5"] });
    expect(c.operacion).toContain("matrícula");
  });

  it("no respalda un número escrito en el código, una ejecución fallida ni un volcado de filas", () => {
    expect(correr("print(14_995)", { salida: "14995" })).toEqual([]);
    expect(correr("print('14.995')", { salida: "14995" })).toEqual([]);
    expect(correr("x", { salida: "14995", error: "El código falló." })).toEqual([]);
    expect(correr("print(df)", { salida: Array.from({ length: 80 }, (_, i) => 100 + i).join("\n") })).toEqual([]);
  });
});

describe("sumarCalculos y calculosVigentes", () => {
  const [base] = calculosDeLlamadas([suma], expediente);

  it("repetir la operación reemplaza su resultado y hay un tope con los más recientes", () => {
    expect(sumarCalculos([base], [{ ...base, cifras: ["15000"] }])).toEqual([{ ...base, cifras: ["15000"] }]);
    const muchos = Array.from({ length: MAX_CALCULOS + 5 }, (_, i) => ({ ...base, operacion: String(i) }));
    const guardados = sumarCalculos([base], muchos);
    expect(guardados).toHaveLength(MAX_CALCULOS);
    expect(guardados.at(-1)?.operacion).toBe(String(MAX_CALCULOS + 4));
  });

  it("una cuenta deja de valer si su documento cambió de versión", () => {
    expect(calculosVigentes([base], expediente)).toEqual([base]);
    expect(calculosVigentes([base], [{ nombre: "Matriz.xlsx", versionId: "v9" }])).toEqual([]);
  });
});
