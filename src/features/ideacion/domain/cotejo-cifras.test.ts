import { describe, expect, it } from "vitest";
import type { PerfilIdea } from "@/db/schema";
import { perfilBase } from "../../../../test/fixtures/perfil-idea";
import { calculosDeLlamadas } from "./calculos";
import { cifrasCitadas, corregirCitas, cotejarCifras, observacionSinRespaldo, textoCotejo, textoSinCotejar } from "./cotejo-cifras";

const perfil: PerfilIdea = {
  ...perfilBase,
  nombre: "Dotación de 306 sedes [2]",
  problema: "Baja conectividad en 306 sedes rurales [2]. La matrícula es de 58.000 estudiantes [1, 2].",
  causas: ["Solo 12 sedes tienen fibra [3]", "Velocidad de 5 Mbps [2]"],
  poblacion: { descripcion: "Estudiantes rurales [2]", cantidad: 58000, fuente: "Matriz" },
  fuentes: [
    { titulo: "UNGRD", url: "https://ungrd.gov.co", documento: null, aporta: "Afectación" },
    { titulo: "Matriz", url: null, documento: "Matriz 4 perfiles.xlsx", aporta: "Sedes y matrícula" },
    { titulo: "Encuesta", url: null, documento: "Encuesta Quinchía.docx", aporta: "Fibra" },
  ],
};

describe("cifrasCitadas", () => {
  it("toma las cifras de la cláusula de cada cita a un documento, sin el nombre ni las fuentes web", () => {
    // Las cifras largas primero.
    expect(cifrasCitadas(perfil)).toEqual([
      { campo: "problema", cifra: "58.000", fuentes: [{ fuente: 2, documento: "Matriz 4 perfiles.xlsx" }], frase: "La matrícula es de 58.000 estudiantes" },
      { campo: "problema", cifra: "306", fuentes: [{ fuente: 2, documento: "Matriz 4 perfiles.xlsx" }], frase: "Baja conectividad en 306 sedes rurales" },
      { campo: "causas.0", cifra: "12", fuentes: [{ fuente: 3, documento: "Encuesta Quinchía.docx" }], frase: "Solo 12 sedes tienen fibra" },
    ]);
  });
});

describe("citas con página", () => {
  // La idea de Eje Cafetero de diciembre de 2026: ninguna de estas citas se cotejaba y la página 74 salía como cifra del presupuesto.
  const conPagina: PerfilIdea = {
    ...perfilBase,
    problema: "Se atienden 2.948 estudiantes y 146 docentes en 29 sedes [1, p. 74, Tabla 71].",
    causas: ["Costo por beneficiario en 29 sedes [1, p. 74], del costo total de $10.436.639.169,28 [2] entre 3.094 beneficiarios [1, p. 74, Tabla 71]"],
    fuentes: [
      { titulo: "Técnico", url: null, documento: "TECNICO.pdf", aporta: "Población" },
      { titulo: "Presupuesto", url: null, documento: "PRESUPUESTO.pdf", aporta: "Costo" },
    ],
  };

  it("coteja las cifras con la fuente y no toma la página ni la tabla por una cifra", () => {
    const vistas = cifrasCitadas(conPagina).filter((c) => /^(problema|causas)/.test(c.campo)).map((c) => [c.cifra, c.fuentes.map((f) => f.fuente)]);
    expect(vistas).toEqual([["10.436.639.169,28", [2]], ["2.948", [1]], ["3.094", [1]], ["146", [1]], ["29", [1]]]);
  });

  it("al corregir una cita conserva la página de la fuente que queda", () => {
    const textos: Record<string, string> = { "TECNICO.pdf": "2.948 estudiantes en 29 sedes, 3.094 en total", "PRESUPUESTO.pdf": "146 docentes. Total 10.436.639.169,28" };
    expect(corregirCitas(conPagina, (d) => textos[d] ?? null).perfil.problema).toBe("Se atienden 2.948 estudiantes y 146 docentes en 29 sedes [1, p. 74, Tabla 71][2].");
  });
});

describe("cotejarCifras", () => {
  const textos: Record<string, string> = {
    "Matriz 4 perfiles.xlsx": "Sede | Matrícula\nTotal sedes | 306\nTotal | 58 000",
  };
  const cotejo = cotejarCifras(cifrasCitadas(perfil), (d) => textos[d] ?? null);

  it("encuentra la cifra con otros separadores y dice cuándo no hay texto para cotejar", () => {
    expect(cotejo.map((c) => [c.cifra, c.encontrada])).toEqual([["58.000", true], ["306", true], ["12", null]]);
    expect(cotejo[0].contexto).toContain("Total | 58 000");
  });

  it("marca la cifra que el documento no tiene", () => {
    const [c] = cotejarCifras([{ campo: "problema", cifra: "310", fuentes: [{ fuente: 2, documento: "Matriz 4 perfiles.xlsx" }], frase: "310 sedes" }], (d) => textos[d] ?? null);
    expect(c.encontrada).toBe(false);
    expect(textoCotejo([c])).toContain('"310" en problema, citada a [2] Matriz 4 perfiles.xlsx: NO aparece');
  });

  it("elige la aparición cuyo contexto se parece a la frase citada", () => {
    const relleno = " fila".repeat(80);
    const texto = `Grado | 39 | 41${relleno}\nDesertores en secundaria: 39 estudiantes${relleno}`;
    const [c] = cotejarCifras([{ campo: "problema", cifra: "39", fuentes: [{ fuente: 2, documento: "d" }], frase: "39 desertores en secundaria" }], () => texto);
    expect(c.contexto).toContain("Desertores en secundaria: 39");
  });

  it("con una cita a varios documentos, basta que la cifra aparezca en uno", () => {
    const textosVarios: Record<string, string> = { "Técnico.docx": "Valor total $17.826.586.000", "Anexo.docx": "Total AMP $13.197.415.200,11" };
    const fuentes = [{ fuente: 1, documento: "Técnico.docx" }, { fuente: 4, documento: "Anexo.docx" }];
    const [a, b] = cotejarCifras([
      { campo: "costoEstimado.base", cifra: "13.197.415.200,11", fuentes, frase: "el simulador AMP da 13.197.415.200,11" },
      { campo: "costoEstimado.base", cifra: "9.999", fuentes, frase: "otra cifra 9.999" },
    ], (d) => textosVarios[d] ?? null);
    expect([a.encontrada, a.en?.fuente, b.encontrada]).toEqual([true, 4, false]);
    expect(textoCotejo([a, b])).toContain("citada a [1] Técnico.docx y [4] Anexo.docx: aparece en [4]");
    expect(textoCotejo([b])).toContain("NO aparece en el texto extraído de ninguno");
  });

  it("no toma la deserción de otro municipio por un entero con los mismos dígitos", () => {
    // El caso de Risaralda: 6,0 y 6,1 «aparecían» en la encuesta de Santa Rosa como 60 y 61.
    const texto = "20 a 59 años | 16\nMayor de 60 años | 0\nLa Unión | 61\nÍndice de deserción | 4,4 % | 7,1 %";
    const citadas = ["6,0", "6,1", "4,4", "7,1"].map((cifra) => ({ campo: "resumen", cifra, fuentes: [{ fuente: 4, documento: "Santa Rosa.docx" }], frase: "deserción" }));
    const cotejadas = cotejarCifras(citadas, () => texto);
    expect(cotejadas.map((c) => c.encontrada)).toEqual([false, false, true, true]);
    const [observacion, ...resto] = observacionSinRespaldo(cotejadas);
    expect(resto).toEqual([]);
    expect(observacion).toMatchObject({ aspecto: "evidencia", severidad: "media", origen: "codigo" });
    expect(observacion.detalle).toContain("6,0, 6,1 en [4] Santa Rosa.docx");
  });

  it("reconoce en millones el redondeo de una cuenta guardada, y no otra cifra parecida", () => {
    // El caso de Salento: el resumen redondeó las dos puntas del costo.
    const conCosto = { ...perfilBase, fuentes: perfil.fuentes, resumen: "Cuesta entre $2.007 millones por equipos y $2.810 millones por prorrateo, no $2.300 millones ni 2.007 equipos [2]." };
    const calculos = [{ herramienta: "calcular", operacion: "prorrateo", documentos: [], versiones: [], cifras: ["2007429998", "2809864391.73"] }];
    const cotejadas = cotejarCifras(cifrasCitadas(conCosto), (d) => textos[d] ?? null, calculos);
    expect(cotejadas.map((c) => [c.cifra, c.multiplicador, c.encontrada])).toEqual([
      ["2.007", 1e6, true], ["2.810", 1e6, true], ["2.300", 1e6, false], ["2.007", undefined, false],
    ]);
  });

  describe("con las hojas de conectividad de Risaralda", () => {
    const una = (cifra: string, texto: string, calculos: Parameters<typeof cotejarCifras>[2] = []) =>
      cotejarCifras([{ campo: "resumen", cifra, fuentes: [{ fuente: 1, documento: "Hoja.xlsx" }], frase: `${cifra} sedes` }], () => texto, calculos)[0];

    it("no toma por cantidad un número dentro de un código, una carpeta o una huella", () => {
      const hoja = "D0655 | Repositorio/MARSELLA/S124_SE SAN ROQUE | D0337: IE SANTA ANA.pdf | 3cb992b95a3cbe9f | 732422abfbaf8d758fa4caad";
      for (const cifra of ["655", "124", "337", "992", "758"]) expect(una(cifra, hoja).encontrada).toBe(false);
      for (const [cifra, texto] of [["200", "perfil de 200Mbps"], ["45", "aula de 45m2"], ["15.191", "COP15.191 millones"], ["306", "sedes306 en total"]]) {
        expect(una(cifra, texto).encontrada).toBe(true);
      }
    });

    it("una cuenta respalda la cifra solo si sus números salen del expediente", () => {
      const cuenta = calculosDeLlamadas(
        [{ toolName: "calcular", input: {}, output: { resultados: [{ etiqueta: "matrícula", expresion: "12496 - 93", resultado: 12403 }, { etiqueta: "con IVA", expresion: "{matrícula} * 1.19", resultado: 14759.57 }] } }],
        [],
      );
      const suelta = una("12.403", "Sede | Matrícula", cuenta);
      expect(suelta).toMatchObject({ encontrada: false, sinOrigen: ["12496"] });
      expect(textoCotejo([suelta])).toContain("no aparecen en los documentos citados: 12496");
      expect(observacionSinRespaldo([suelta])).toMatchObject([{ severidad: "media", detalle: expect.stringContaining("12.403 (usa 12496)") }]);
      expect(una("14.759,57", "Sede | Matrícula", cuenta).sinOrigen).toEqual(["12496"]);
      expect(una("14.759,57", "Matrícula total: 12.496", cuenta)).toMatchObject({ encontrada: true });
      const conteo = { herramienta: "calcularTablasExpediente", operacion: "suma", documentos: ["Hoja.xlsx"], versiones: ["v1"], cifras: ["12496"] };
      expect(una("12.403", "Sede | Matrícula", [conteo, ...cuenta])).toMatchObject({ encontrada: true });
      // Las cuentas guardadas antes no dicen de dónde salen sus números.
      expect(una("12.403", "Sede | Matrícula", cuenta.map((c) => ({ ...c, operandos: undefined }))).encontrada).toBe(true);
    });
  });

  it("no observa las cifras respaldadas ni las que no se pudieron cotejar", () => {
    expect(observacionSinRespaldo(cotejo)).toEqual([]);
  });

  it("no arma texto sin cifras citadas a documentos", () => {
    expect(textoCotejo([])).toBeNull();
  });
});

describe("corregirCitas", () => {
  const fuentes: PerfilIdea["fuentes"] = [
    { titulo: "Documento técnico", url: null, documento: "Documento técnico.docx", aporta: "Metas" },
    { titulo: "Ficha", url: null, documento: "Ficha de evaluación.docx", aporta: "Productos" },
    { titulo: "UNGRD", url: "https://ungrd.gov.co", documento: null, aporta: "Afectación" },
  ];
  const textos: Record<string, string> = {
    "Documento técnico.docx": "Se formarán mínimo 114 docentes y se instalarán 308 puntos.",
    "Ficha de evaluación.docx": "Diplomado para 116 docentes en 306 sedes.",
  };
  const textoDe = (documento: string) => textos[documento] ?? null;

  it("cita la cifra al documento de la lista que sí la trae", () => {
    // El caso de Risaralda: 114 docentes citados a la ficha, que dice 116.
    const { perfil: corregido, correcciones } = corregirCitas(
      { ...perfilBase, fuentes, alternativa: { ...perfilBase.alternativa, productos: ["Diplomado para 114 docentes [2]"] } },
      textoDe,
    );
    expect(corregido.alternativa.productos).toEqual(["Diplomado para 114 docentes [1]"]);
    expect(correcciones).toEqual([{ campo: "alternativa.productos.0", antes: [2], despues: [1], cifras: ["114"] }]);
  });

  it("conserva la fuente original si respalda otra cifra de la cláusula", () => {
    const { perfil: corregido } = corregirCitas({ ...perfilBase, fuentes, problema: "Hay 306 sedes y 308 puntos [2]." }, textoDe);
    expect(corregido.problema).toBe("Hay 306 sedes y 308 puntos [1, 2].");
  });

  it("no toca una cita respaldada, una cifra que ningún documento trae ni una fuente web", () => {
    const entrada = {
      ...perfilBase,
      fuentes,
      problema: "Hay 306 sedes [2]. Se afectaron 4.313 centros [2]. El sismo afectó 497 municipios [3].",
    };
    const { perfil: corregido, correcciones } = corregirCitas(entrada, textoDe);
    expect(corregido).toBe(entrada);
    expect(correcciones).toEqual([]);
  });

  it("no cambia una cifra que es el total de la hoja citada, aunque otra fuente traiga el número por azar", () => {
    // El caso de Risaralda: los 700 portátiles pasaban a la cotización del acuerdo marco.
    const hojas: Record<string, string> = {
      "Portátiles.xlsx": "MUNICIPIO | SEDE | Equipos\nApía | Sede A | 300\nBalboa | Sede B | 250\nGuática | Sede C | 150",
      "Cotización.xlsb": "Ítem | Zona | Valor\nEnlace | 3 | 700\nFirewall | 1 | 66",
    };
    const entrada = {
      ...perfilBase,
      fuentes: [
        { titulo: "Cotización", url: null, documento: "Cotización.xlsb", aporta: "Conectividad" },
        { titulo: "Portátiles", url: null, documento: "Portátiles.xlsx", aporta: "Equipos" },
      ],
      problema: "Se entregan 700 portátiles [2].",
    };
    expect(corregirCitas(entrada, (d) => hojas[d] ?? null).correcciones).toEqual([]);
    const [c] = cotejarCifras(cifrasCitadas(entrada), (d) => hojas[d] ?? null);
    expect([c.encontrada, c.en?.fuente]).toEqual([true, 2]);
    expect(c.contexto).toContain('suma de la columna "Equipos" en 3 filas');
  });

  it("toma las citas pegadas como una sola", () => {
    const entrada = { ...perfilBase, fuentes, problema: "Hay 306 sedes y 308 puntos [2][1]." };
    expect(corregirCitas(entrada, textoDe).correcciones).toEqual([]);
  });
});

describe("textoSinCotejar", () => {
  it("dice sobre qué documento se calculó una cifra citada a otra fuente", () => {
    const citada = (cifra: string) => ({ campo: "resumen", cifra, fuentes: [{ fuente: 6, documento: "Certificado en borrador" }], frase: "" });
    const calculo = { herramienta: "calcularTablasExpediente", operacion: "{}", documentos: ["Anexo A.xlsx"], versiones: [], cifras: ["14995"] };
    const texto = textoSinCotejar([citada("14.995"), citada("306")], [calculo]);
    expect(texto).toContain("- [6] Certificado en borrador: 14.995 (la calculó calcularTablasExpediente sobre Anexo A.xlsx), 306");
    expect(textoSinCotejar([])).toBeNull();
  });

  it("no atribuye a una cuenta una cifra que solo comparte los dígitos ni una corta que sale por azar", () => {
    const cruce = { herramienta: "cruzarTablasExpediente", operacion: "{}", documentos: ["Matriz.xlsx"], versiones: [], cifras: ["71", "95", "10", "137", "15024", "453"] };
    const citada = (cifra: string) => ({ campo: "resumen", cifra, fuentes: [{ fuente: 4, documento: "Encuestas" }], frase: "" });
    expect(textoSinCotejar(["7,1", "9,5", "10", "1,37"].map(citada), [cruce])).not.toContain("la calculó");
    expect(textoSinCotejar([citada("15.024")], [cruce])).toContain("15.024 (la calculó");
    expect(textoSinCotejar([citada("7,1")], [{ ...cruce, cifras: ["7.1"] }])).toContain("7,1 (la calculó");
  });
});
