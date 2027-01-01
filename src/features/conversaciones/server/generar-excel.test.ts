import JSZip from "jszip";
import { generateText } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { paginaHtmlLibro } from "@/lib/documentos/vista-xlsx";
import { descargarDocumento, subirArchivo } from "@/lib/storage";
import { archivoHugo } from "../documentos";
import { documentosDelTurno } from "./generar-documento";
import { avisosDeIva, avisosFormulasVacias, libroEntrada, problemaDelLibro, type LibroGuardado } from "./generar-excel";
import type { LibroAbierto } from "../domain/cotejar-filas";

vi.mock("@/lib/storage", () => ({ subirArchivo: vi.fn(), descargarDocumento: vi.fn(), crearUrlDeDescarga: vi.fn() }));
vi.mock("../data/listar-imagenes-expediente", () => ({ listarImagenesExpediente: vi.fn().mockResolvedValue([]) }));
vi.mock("ai", async (original) => ({ ...(await original<typeof import("ai")>()), generateText: vi.fn() }));
vi.mock("@/lib/ai/models", () => ({ modelo: vi.fn(), muestreoDeterminista: () => ({}), modeloVision: vi.fn() }));
vi.mock("@/env", () => ({ env: { LATEX_URL: "http://localhost:8891", LATEX_TOKEN: "prueba" } }));

const PROYECTO = "6f1c2a4e-8b3d-4c5e-9f7a-1b2c3d4e5f60";
const contexto = { toolCallId: "1", messages: [], context: {} };
const guardado = new Map<string, Uint8Array>();

const cotizacion: LibroGuardado = {
  para: "externo",
  titulo: "Cotización de equipos",
  hojas: [
    {
      nombre: "Cotización: equipos/2026",
      instrucciones: ["Llene solo las celdas amarillas."],
      columnas: [
        { titulo: "Ítem", tipo: "texto" },
        { titulo: "Cantidad", tipo: "numero" },
        { titulo: "Valor unitario", tipo: "pesos", llenar: true },
        { titulo: "Total", tipo: "pesos", formula: "{Cantidad} * {Valor unitario}", sumar: true },
      ],
      filas: [["Portátil & cargador", "885", "2450000", ""], ["Tableta", "223", "", ""]],
    },
  ],
  fuentes: ["DOCUMENTO TECNICO.pdf, pág. 82"],
};

beforeEach(() => {
  guardado.clear();
  vi.mocked(subirArchivo).mockImplementation(async (ruta, bytes) => void guardado.set(ruta, bytes));
  vi.mocked(descargarDocumento).mockImplementation(async (ruta) => new Uint8Array(guardado.get(ruta)!));
});

const generar = async (libro: LibroGuardado) => {
  const turno = documentosDelTurno({ proyectoId: PROYECTO });
  const salida = (await turno.generarExcel.execute!(libro, contexto)) as { archivos: unknown[]; error?: string };
  const archivo = salida.archivos[0] ? archivoHugo.parse(salida.archivos[0]).archivo : null;
  return { turno, salida, archivo, bytes: archivo ? guardado.get(`${PROYECTO}/generados/${archivo}`)! : null };
};

describe("generarExcel", () => {
  it("le dice a Hugo lo que dan las fórmulas, sin lo que falta por llenar", async () => {
    const { salida } = await generar(cotizacion);
    expect(salida).toMatchObject({ cuentas: [{ hoja: "Cotización: equipos/2026", filas: [{ fila: "Portátil & cargador", Total: 2168250000 }], total: { Total: 2168250000 } }] });
    const vacio = { ...cotizacion, hojas: [{ ...cotizacion.hojas[0], filas: [["Portátil", "885", "", ""]] }] };
    expect((await generar(vacio)).salida).not.toHaveProperty("cuentas");
  });

  it("entrega un libro con fórmulas y valores, celdas para llenar y la descarga", async () => {
    const { turno, archivo, bytes } = await generar(cotizacion);
    const libro = XLSX.read(bytes!, { type: "array" });
    // Lo recibe un proveedor: la hoja de fuentes no va.
    expect(libro.SheetNames).toEqual(["Cotización equipos 2026"]);
    const hoja = libro.Sheets[libro.SheetNames[0]];
    expect(hoja.A5.v).toBe("Portátil & cargador");
    expect(hoja.D5).toMatchObject({ v: 885 * 2450000, f: expect.stringContaining("B5*C5") });
    expect(hoja.D7).toMatchObject({ v: 885 * 2450000, f: expect.stringContaining("SUM(D5:D6)") });
    expect(turno.conDescargas("Listo.")).toContain(`/api/documentos-hugo/${PROYECTO}/${archivo}`);
    expect(await paginaHtmlLibro(bytes!, { titulo: "x" })).toContain("Llene solo las celdas amarillas.");
  });

  it("repone las tildes que Hugo no escribió, y la fórmula sigue a su columna", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(generateText).mockImplementationOnce(async ({ prompt }) => ({
      output: { textos: JSON.parse(prompt as string).map(({ n, texto }: { n: number; texto: string }) => ({ n, texto: texto.replace("cotizacion", "cotización").replace("Disenios", "Diseños").replace("Codigo", "Código") })) },
    }) as never);
    const { bytes, salida } = await generar({
      para: "externo",
      titulo: "Cuadro de cotizacion",
      hojas: [{
        nombre: "Cuadro",
        columnas: [{ titulo: "Codigo", tipo: "texto" }, { titulo: "Disenios", tipo: "numero" }, { titulo: "Doble", tipo: "numero", formula: "{Disenios} * 2" }],
        filas: [["A1", "3", ""]],
      }],
    });
    expect(salida.error).toBeUndefined();
    const hoja = XLSX.read(bytes!, { type: "array" }).Sheets.Cuadro;
    const celdas = Object.values(hoja).flatMap((c) => (c && typeof c === "object" && "v" in c ? [c.v] : []));
    expect(celdas).toEqual(expect.arrayContaining(["Código", "Diseños", 6]));
  });

  it("deja las fuentes en uno interno y se puede volver a leer para cambiarlo", async () => {
    const { turno, archivo, bytes } = await generar({ ...cotizacion, para: "interno" });
    expect(XLSX.read(bytes!, { type: "array" }).SheetNames).toContain("Fuentes");
    const leido = await turno.leerDocumentoGenerado.execute!({ archivo: archivo! }, contexto);
    expect(leido).toMatchObject({ libro: { titulo: cotizacion.titulo } });
    expect(await turno.editarDocumento.execute!({ archivo: archivo!, titulo: "Otro" }, contexto)).toMatchObject({ error: expect.stringContaining("generarExcel") });
  });

  it("no entrega un libro mal armado y dice qué corregir", async () => {
    const con = (cambio: Partial<LibroGuardado["hojas"][number]>) => generar({ ...cotizacion, hojas: [{ ...cotizacion.hojas[0], ...cambio }] });
    expect((await con({ filas: [["Portátil", "1"]] })).salida.error).toContain("2 celdas y hay 4 columnas");
    expect((await con({ instrucciones: ["Pregúntele a Hugo."] })).salida.error).toContain("alguien de afuera");
    expect((await con({ filas: [["Districom", "885", "2450000", ""], ["Andina", "885", "2510000", ""], ["Promedio", "885", "2480000", ""]] })).salida.error).toContain("una columna por proveedor");
    const sedes = await con({
      columnas: [{ titulo: "Sede", tipo: "texto" }, { titulo: "Código DANE", tipo: "texto" }],
      filas: [["La Unión", "166001"], ["El Roble", "166001"]],
    });
    expect(sedes.salida.error).toContain("dos sedes distintas");
    expect(guardado.size).toBe(0);
  });
});

describe("datos de generarExcel", () => {
  const hoja = cotizacion.hojas[0];
  const con = (cambio: Partial<typeof hoja>) => generar({ ...cotizacion, hojas: [{ ...hoja, ...cambio }] });

  it.each(["40 rollos", "800 pesos", "1,2.3"])("localiza el dato que dejaría una cuenta incompleta, %s", async (dato) => {
    const { salida } = await con({ filas: [...hoja.filas, ["Material", dato, "3", ""]] });
    expect(salida.error).toMatch(/fila 3.*Cantidad.*decimal/);
  });

  it("lee el punto decimal y exige el signo de porcentaje", async () => {
    const columnas = hoja.columnas.map((c, i) => i === 2 ? { ...c, tipo: "porcentaje" as const } : c);
    for (const dato of ["1", "0.5"]) {
      expect((await con({ columnas, filas: [["A", "3", dato, ""]] })).salida.error).toMatch(/fila 1.*Valor unitario.*%/);
    }
    const { bytes } = await con({ columnas, filas: [["A", "1.1250", "1%", ""], ["B", "4", "0.5%", ""], ["C", "3", "NO COTIZADO", ""]] });
    const libro = XLSX.read(bytes!, { type: "array" });
    const datos = libro.Sheets[libro.SheetNames[0]];
    expect(datos.B5.v).toBe(1.125);
    expect(datos.D8.v).toBeCloseTo(0.03125, 8);
    expect(datos.C7.v).toBe("NO COTIZADO");
  });

  it("filtra la pestaña y los rótulos de resumen sin confundir artículos", async () => {
    expect((await con({ nombre: "Nota interna de gerencia" })).salida.error).toContain("alguien de afuera");
    const filas = [["Total Station", "1", "20", ""], ["Total Quartz 9000", "1", "8", ""]];
    expect((await con({ filas })).salida.error).toBeUndefined();
    expect((await con({ filas: [...filas, ["Gran total:", "2", "28", ""]] })).salida.error).toContain("sumar");
  });

  it("guarda fechas de calendario, incluidas las bisiestas, sin desplazar el día", async () => {
    const columnas = [{ titulo: "Entrega", tipo: "fecha" as const }];
    const { bytes } = await con({ columnas, filas: [["2028-02-29"], ["01/03/2028"], [""]] });
    const libro = XLSX.read(bytes!, { type: "array", cellNF: true });
    const datos = libro.Sheets[libro.SheetNames[0]];
    expect(datos.A5).toMatchObject({ t: "n", z: "dd/mm/yyyy", v: 46812 });
    expect(datos.A6.v).toBe(datos.A5.v + 1);
    expect((await con({ columnas, filas: [["2027-02-29"]] })).salida.error).toMatch(/fila 1.*Entrega/);
  });
});

it("al regenerar conserva la cifra histórica y distingue las entradas con el nuevo contrato", async () => {
  const hoja = cotizacion.hojas[0];
  const columnas = hoja.columnas.map((c, i) => i === 2 ? { ...c, tipo: "porcentaje" as const } : c);
  const libro = { ...cotizacion, hojas: [{ ...hoja, columnas, filas: [["A", "1.1250", "1%", ""]] }] };
  const { turno, archivo } = await generar(libro);
  const leer = async () => (await turno.leerDocumentoGenerado.execute!({ archivo: archivo! }, contexto)) as { libro: LibroGuardado };
  expect((await leer()).libro.hojas[0].filas).toEqual(libro.hojas[0].filas);

  const filas = [["A", "1.125", "1", ""], ["B", "$1.000", "0.5", ""]];
  const anterior = { ...libro, hojas: [{ ...hoja, columnas, filas }] };
  guardado.set(`${PROYECTO}/generados/${archivo!.replace(".xlsx", ".json")}`, new TextEncoder().encode(JSON.stringify({ libro: anterior })));
  const { bytes } = await generar((await leer()).libro);
  const nuevo = XLSX.read(bytes!, { type: "array" });
  const datos = nuevo.Sheets[nuevo.SheetNames[0]];
  expect(datos.D5.v).toBe(1125);
  expect(datos.D6.v).toBe(500);
});

it("repite el encabezado de cada hoja, numera las páginas y deja crecer las filas del proveedor", async () => {
  const hoja = cotizacion.hojas[0];
  const { bytes } = await generar({ ...cotizacion, hojas: [hoja, {
    nombre: "D'agua",
    columnas: [{ titulo: "Marca", tipo: "texto", llenar: true }],
    filas: [["Marca\nSerie\nColor\nAño"]],
  }] });
  const zip = await JSZip.loadAsync(bytes!);
  const libro = await zip.file("xl/workbook.xml")!.async("string");
  expect(libro).toContain("'Cotización equipos 2026'!$4:$4");
  expect(libro).toContain("'D''agua'!$3:$3");
  const oferta = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  expect(oferta).toContain("Página &amp;P de &amp;N");
  expect(oferta).toContain('min="3" max="3" width="22"');
  expect(oferta).toContain('conditionalFormatting sqref="C5:C6"');
  expect(oferta).toMatch(/ISTEXT\(C5\).*NO COTIZADO.*NO APLICA.*N\/A/);
  const marca = await zip.file("xl/worksheets/sheet2.xml")!.async("string");
  expect(marca).not.toContain("conditionalFormatting");
  expect(marca).toContain('width="28"');
  expect(marca).toContain('<row r="4" ht="57">');
});

it("distingue la marca Total de un resumen tras el código del ítem", async () => {
  const columnas = [
    { titulo: "Código", tipo: "texto" as const },
    { titulo: "Marca", tipo: "texto" as const },
    { titulo: "Concepto", tipo: "texto" as const },
    { titulo: "Costo", tipo: "pesos" as const, sumar: true },
  ];
  const filas = [["A-45", "Total", "Lubricante", "68"]];
  const libro = { ...cotizacion, hojas: [{ nombre: "Compras", columnas, filas }] };
  expect((await generar(libro)).salida.error).toBeUndefined();
  filas.push(["A-46", "", "Filtro", "36"], ["A-47", "", "Total de servicios", "104"]);
  expect((await generar(libro)).salida.error).toContain("sumar");
});

describe("controles de las cifras de entrada", () => {
  const tabla = (columnas: LibroGuardado["hojas"][number]["columnas"], filas: string[][]): LibroGuardado =>
    ({ para: "interno", titulo: "Análisis", hojas: [{ nombre: "Datos", columnas, filas }] });
  const costo = { titulo: "Costo", tipo: "pesos" as const };
  const conceptos = [{ titulo: "Concepto", tipo: "texto" as const }, costo];

  it("junta hasta ocho celdas de distintos tipos incluso sin fórmulas", () => {
    const columnas = [costo, { titulo: "Entrega", tipo: "fecha" as const }, { titulo: "Avance", tipo: "porcentaje" as const }];
    const problema = problemaDelLibro(tabla(columnas, [["1.250", "31/2/2026", "1"], ["$ 850.000", "30/2/2028", "0.5"], ["1.500.000", "3/15/2027", "99"]]));
    expect(problema).toMatch(/fila 1.*Costo.*1250.*1.2500/);
    expect(problema?.match(/fila /g)).toHaveLength(8);
    expect(problema?.match(/Escribe/g)).toHaveLength(4);
    expect(problema).not.toContain("«99»");
  });

  it("acepta fechas cortas y conserva los textos pendientes", async () => {
    const { bytes } = await generar(tabla([{ titulo: "Día", tipo: "fecha" }, costo], [["1/3/2026", "Por definir"], ["Pendiente", "1.2500"]]));
    const hoja = XLSX.read(bytes!, { type: "array" }).Sheets.Datos;
    expect(hoja.A4.v).toBe(46082);
    expect(hoja.B4.v).toBe("Por definir");
    expect(hoja.A5.v).toBe("Pendiente");
    expect(hoja.B5.v).toBe(1.25);
  });

  it("solo exime NO COTIZADO en casillas obligatorias, no en cargos opcionales", async () => {
    const { bytes } = await generar({
      para: "externo",
      titulo: "Oferta con flete",
      hojas: [{
        nombre: "Oferta",
        columnas: [
          { titulo: "Cantidad", tipo: "numero" },
          { titulo: "Precio", tipo: "pesos", llenar: true },
          { titulo: "Flete", tipo: "pesos", llenar: true },
          { titulo: "Total", tipo: "pesos", formula: "({Precio}+{Flete})*{Cantidad}", sumar: true },
        ],
        filas: [["10", "", "", ""]],
      }],
    });
    const xml = await (await JSZip.loadAsync(bytes!)).file("xl/worksheets/sheet1.xml")!.async("string");
    expect(xml).toMatch(/sqref="B4:B4".*AND\(ISTEXT\(B4\),B4&lt;&gt;&quot;NO COTIZADO&quot;/);
    expect(xml).toContain('sqref="C4:C4"><cfRule type="expression" dxfId="0" priority="3"><formula>ISTEXT(C4)</formula>');
  });

  it("recupera cifras históricas sin exponentes ni decimales accidentales", async () => {
    const viejo = tabla([costo, { titulo: "Tasa", tipo: "porcentaje" }], [["0.0000001", "14%"], ["0.125", "29"]]);
    const anterior = tabla([costo], [["1.250"]]);
    expect(libroEntrada.parse({ ...anterior, versionNumeros: 2 }).hojas[0].filas).toEqual([["1.2500"]]);
    expect(libroEntrada.parse(anterior).hojas[0].filas).toEqual([["1250"]]);
    const leido = libroEntrada.parse(viejo);
    expect(leido.hojas[0].filas).toEqual([["0.0000001", "14%"], ["0.125", "29%"]]);
    const { bytes } = await generar(leido);
    expect(XLSX.read(bytes!, { type: "array" }).Sheets.Datos.A4.v).toBe(1e-7);
    expect(problemaDelLibro(tabla([{ titulo: "Toneladas", tipo: "numero" }], [["0.125"], ["1234.567"]]))).toBeNull();
  });

  it.each([
    ["Factor", "numero", ["1", "0.19", "1.19"]],
    ["Cantidad", "numero", ["1", "1", "2"]],
    ["Costo", "pesos", ["0", "0", "0"]],
  ] as const)("no confunde coincidencias en %s con un total manual", (titulo, tipo, cifras) => {
    expect(problemaDelLibro(tabla([{ titulo, tipo }], cifras.map((v) => [v])))).toBeNull();
  });

  it("exige dos importes previos en la misma columna para devolver una fila de total", () => {
    const filas = [["Aporte Nación", "1000000000"], ["Valor total del proyecto", "1500000000"]];
    expect(problemaDelLibro(tabla(conceptos, filas))).toBeNull();
    expect(problemaDelLibro(tabla(conceptos, [["Aporte local", "400000000"], ...filas]))).toMatch(/fila 3.*sumar/);
  });

  it("reconoce el importe acumulado solo si deja columna vacía y no frena ítems normales", () => {
    const conUnidad = [{ titulo: "Concepto", tipo: "texto" as const }, { titulo: "Unidad", tipo: "texto" as const }, costo];
    const filas = [["Acero", "kg", "40"], ["Arena", "m3", "13"]];
    expect(problemaDelLibro(tabla(conUnidad, [...filas, ["Costo directo", "", "53"]]))).toMatch(/fila 3.*sumar/);
    const capitulos = [...filas, ["Subtotal capítulo 1", "", "53"], ["Gas", "m3", "15"], ["Luz", "kWh", "8"], ["Servicios", "", "23"]];
    expect(problemaDelLibro(tabla(conUnidad, capitulos))).toMatch(/fila 3.*fila 6/);
    // Mouse, Teclado y Monitor llenan todas las columnas: coincidir en suma no es un total a mano.
    expect(problemaDelLibro(tabla(conceptos, [["Mouse", "500000"], ["Teclado", "500000"], ["Monitor", "1000000"]]))).toBeNull();
    expect(problemaDelLibro(tabla(conceptos, [["Promedio", "80"]]))).toBeNull();
    for (const titulo of ["Nombre de la marca", "Proveedor"]) {
      expect(problemaDelLibro(tabla([{ titulo, tipo: "texto" }, costo], [["Otra", "10"], ["Total", "20"]]))).toBeNull();
    }
  });

  it.each([["Cantidad", "Valor unitario"], ["Cant.", "P.U."], ["Unidades", "Tarifa por unidad"]])("sigue la dependencia de %s y %s", (cantidad, precio) => {
    const columnas: LibroGuardado["hojas"][number]["columnas"] = [
      { titulo: cantidad, tipo: "numero" as const }, { ...costo, titulo: precio },
      { ...costo, titulo: "IVA", formula: `{${precio}}*19%` },
      { ...costo, titulo: "Importe", formula: "{IVA}*2", sumar: true },
    ];
    const filas = [["9", "300", "", ""]];
    expect(problemaDelLibro(tabla(columnas, filas))).toMatch(/por unidad.*Importe/);
    // Sumar la cantidad no cuenta como multiplicar.
    columnas[3].formula = `{${precio}}+{${cantidad}}`;
    expect(problemaDelLibro(tabla(columnas, filas))).toMatch(/por unidad.*Importe/);
    columnas[2].formula += `*{${cantidad}}`;
    columnas[3].formula = "{IVA}*2";
    expect(problemaDelLibro(tabla(columnas, filas))).toBeNull();
    columnas[1].sumar = true;
    expect(problemaDelLibro(tabla(columnas, filas))).toContain("por unidad");
  });

  it("permite multiplicar el unitario por cualquier columna numérica y no fija una sola si hay varias", () => {
    expect(problemaDelLibro(tabla([
      { titulo: "Cantidad de sedes", tipo: "numero" }, { titulo: "Meses", tipo: "numero" },
      { titulo: "Valor unitario mensual", tipo: "pesos" },
      { titulo: "Total contrato", tipo: "pesos", formula: "{Valor unitario mensual}*{Meses}", sumar: true },
    ], [["4", "12", "500000", ""]]))).toBeNull();
    expect(problemaDelLibro(tabla([
      { titulo: "Unidades Apía", tipo: "numero" }, { titulo: "Balboa", tipo: "numero" },
      { titulo: "Valor unitario", tipo: "pesos" },
      { titulo: "Total Balboa", tipo: "pesos", formula: "{Balboa}*{Valor unitario}", sumar: true },
    ], [["5", "3", "100000", ""]]))).toBeNull();
    const err = problemaDelLibro(tabla([
      { titulo: "Unidades Apía", tipo: "numero" }, { titulo: "Balboa", tipo: "numero" },
      { titulo: "Valor unitario", tipo: "pesos", sumar: true },
    ], [["5", "3", "100000"]]));
    expect(err).toContain("columna de cantidad correspondiente");
    expect(err).not.toContain("Unidades Apía");
    // Sin una columna de cantidad clara (p. ej. solo Distancia km), no rechaza ni propone multiplicar por Distancia.
    expect(problemaDelLibro(tabla([
      { titulo: "Ruta", tipo: "texto" },
      { titulo: "Distancia (km)", tipo: "numero" },
      { titulo: "Tarifa unitaria por viaje", tipo: "pesos", sumar: true },
    ], [["Pereira - Apía", "68", "850000"]]))).toBeNull();
    const conDistanciaYCantidad = problemaDelLibro(tabla([
      { titulo: "Distancia (km)", tipo: "numero" },
      { titulo: "Cantidad", tipo: "numero" },
      { titulo: "Tarifa unitaria por viaje", tipo: "pesos", sumar: true },
    ], [["68", "4", "850000"]]));
    expect(conDistanciaYCantidad).toContain("columna de cantidad correspondiente");
    expect(conDistanciaYCantidad).not.toContain("Distancia (km)");
  });

  it("no devuelve fórmulas vacías en columnas no sumadas y en una resta solo dice qué dato falta", () => {
    // Columna Diferencia no suma a ningún total: que un ítem nuevo no tenga presupuesto no se devuelve.
    const comparativo = tabla([
      { titulo: "Ítem", tipo: "texto" },
      { titulo: "Prov A", tipo: "pesos" },
      { titulo: "Prov B", tipo: "pesos" },
      { titulo: "Promedio", tipo: "pesos", formula: "PROMEDIO({Prov A}, {Prov B})" },
      { titulo: "Presupuesto", tipo: "pesos" },
      { titulo: "Diferencia", tipo: "pesos", formula: "{Promedio} - {Presupuesto}" },
    ], [
      ["Portátil", "2900000", "3000000", "", "2850000", ""],
      ["Estuche nuevo", "45000", "48000", "", "", ""],
    ]);
    expect(avisosFormulasVacias(comparativo)).toEqual([]);

    // En una resta que sí suma al total, dice qué dato falta y nada de PROMEDIO ni SUMA.
    const conDescuento = tabla([
      { titulo: "Ítem", tipo: "texto" },
      { titulo: "Precio", tipo: "pesos" },
      { titulo: "Descuento", tipo: "pesos" },
      { titulo: "Neto", tipo: "pesos", formula: "{Precio} - {Descuento}", sumar: true },
    ], [
      ["Portátil", "2800000", "100000", ""],
      ["Tableta", "900000", "", ""],
    ]);
    const avisos = avisosFormulasVacias(conDescuento);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('porque falta "Descuento".');
    expect(avisos[0]).not.toMatch(/PROMEDIO|SUMA/);
  });

  it("señala una tarifa de IVA dividida dos veces, y no las tarifas bien escritas ni otros porcentajes", () => {
    const con = (titulo: string, ...valores: string[]): LibroGuardado => ({
      para: "externo",
      titulo: "Cotización",
      hojas: [{ nombre: "Ítems", columnas: [{ titulo: "Ítem", tipo: "texto" }, { titulo, tipo: "porcentaje" }], filas: valores.map((v, i) => [`Ítem ${i + 1}`, v]) }],
    });
    expect(avisosDeIva(con("Tarifa de IVA", "0%", "0.19%", "0.05%"))).toEqual([expect.stringContaining('fila 2, "Tarifa de IVA" dice 0.19%')]);
    expect(avisosDeIva(con("IVA", "0.05 %"))).toHaveLength(1);
    expect(avisosDeIva(con("IVA", "19%", "5%", "0%", "", "8 %"))).toEqual([]);
    expect(avisosDeIva(con("Rendimiento", "0.19%"))).toEqual([]);
  });

  it("devuelve el cuadro para cotizar si «con IVA» solo da el impuesto, y lo entrega al corregirlo", async () => {
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const cuadro = (formula: string): LibroGuardado => ({
      para: "externo",
      titulo: "Cotización de uniformes",
      hojas: [{
        nombre: "Uniformes",
        columnas: [
          { titulo: "Prenda", tipo: "texto" }, { titulo: "Cantidad", tipo: "numero" }, { titulo: "Valor unitario", tipo: "pesos", llenar: true },
          { titulo: "Valor unitario con IVA", tipo: "pesos", formula }, { titulo: "Total", tipo: "pesos", formula: "{Cantidad} * {Valor unitario con IVA}", sumar: true },
        ],
        filas: [["Chaqueta", "12", "", "", ""], ["Botas", "20", "", "", ""]],
      }],
    });
    const malo = (await turno.generarExcel.execute!(cuadro("{Valor unitario} * 19%"), contexto)) as { archivos: unknown[]; error?: string };
    expect(malo.archivos).toEqual([]);
    expect(malo.error).toContain('"Valor unitario con IVA" solo da el IVA');
    const bueno = (await turno.generarExcel.execute!(cuadro("{Valor unitario} * 1.19"), contexto)) as { archivos: unknown[]; error?: string };
    expect(bueno.error).toBeUndefined();
    expect(bueno.archivos).toHaveLength(1);
  });

  it("devuelve una vez cuando falta una fila o cambia una cantidad copiada, y al repetir entrega con aviso visible", async () => {
    const abierto: LibroAbierto = {
      documento: "Dotacion Quindio.xlsx",
      hojas: () => [{
        nombre: "Listado",
        filas: [
          ["Municipio", "Sede", "Código DANE", "Portátiles"],
          ["Circasia", "San Juan", "063001057931", 40],
          ["Circasia", "Llano Grande", "063001026226", 17],
          ["Circasia", "La Mesa", "063001054580", 47],
          ["Filandia", "El Roble", "063001019494", 55],
        ],
      }],
    };
    const turno = documentosDelTurno({ proyectoId: PROYECTO }, { librosAbiertos: () => [abierto] });
    const incompleto: LibroGuardado = {
      para: "externo",
      titulo: "Dotación Circasia",
      hojas: [{
        nombre: "Circasia",
        columnas: [
          { titulo: "Municipio", tipo: "texto" }, { titulo: "Sede", tipo: "texto" },
          { titulo: "Código DANE", tipo: "texto" }, { titulo: "Portátiles", tipo: "numero", sumar: true },
        ],
        filas: [
          ["Circasia", "San Juan", "63001057931", "41"],
          ["Circasia", "Llano Grande", "63001026226", "17"],
        ],
      }],
    };

    const primero = (await turno.generarExcel.execute!(incompleto, contexto)) as { archivos: unknown[]; error?: string };
    expect(primero.archivos).toEqual([]);
    expect(primero.error).toContain("La Mesa (063001054580)");
    expect(primero.error).toContain("41 en vez de 40");

    // Si repite igual porque lo dejó a propósito, se entrega con el aviso visible para el equipo.
    const segundo = (await turno.generarExcel.execute!(incompleto, contexto)) as { archivos: unknown[]; aviso?: string; error?: string };
    expect(segundo.error).toBeUndefined();
    expect(segundo.archivos).toHaveLength(1);
    expect(Object.keys(segundo).sort()).toEqual(["archivos", "aviso", "cuentas", "notaCuentas"]);
    expect(segundo.aviso).toContain("La Mesa (063001054580)");
    expect(turno.conDescargas("Listo.")).toContain("Revisa esto en el Excel antes de usarlo");
    expect(turno.conDescargas("Listo.")).toContain("La Mesa (063001054580)");

    // Si lo corrige, se entrega sin aviso de revisión y con la misma forma exacta de main (sin campos MCP).
    const corregido: LibroGuardado = {
      ...incompleto,
      hojas: [{
        ...incompleto.hojas[0],
        filas: [
          ["Circasia", "San Juan", "63001057931", "40"],
          ["Circasia", "Llano Grande", "63001026226", "17"],
          ["Circasia", "La Mesa", "63001054580", "47"],
        ],
      }],
    };
    const tercero = (await turno.generarExcel.execute!(corregido, contexto)) as { archivos: unknown[]; aviso?: string; error?: string };
    expect(tercero.error).toBeUndefined();
    expect(tercero.aviso).toBeUndefined();
    expect(Object.keys(tercero).sort()).toEqual(["archivos", "cuentas", "notaCuentas"]);
    expect(turno.conDescargas("Listo.")).not.toContain("Revisa esto en el Excel antes de usarlo");
  });

  it("devuelve una vez cuando una fórmula queda vacía por falta de un dato y baja el total, sin frenar cuadros por llenar ni capítulos", async () => {
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const estudio: LibroGuardado = {
      para: "interno",
      titulo: "Estudio de mercado",
      hojas: [{
        nombre: "Estudio",
        columnas: [
          { titulo: "Ítem", tipo: "texto" },
          { titulo: "Cantidad", tipo: "numero" },
          { titulo: "Prov A", tipo: "pesos" },
          { titulo: "Prov B", tipo: "pesos" },
          { titulo: "Prov C", tipo: "pesos" },
          { titulo: "Cotizan", tipo: "numero" },
          { titulo: "Promedio", tipo: "pesos", formula: "({Prov A} + {Prov B} + {Prov C}) / {Cotizan}" },
          { titulo: "Total", tipo: "pesos", formula: "{Cantidad} * {Promedio}", sumar: true },
        ],
        filas: [
          ["1", "DOTACIÓN", "", "", "", "", "", ""],
          ["1.1", "385", "2950000", "2850000", "2815000", "3", "", ""],
          ["1.3", "42", "4320000", "4100000", "", "2", "", ""],
        ],
      }],
    };
    const primero = (await turno.generarExcel.execute!(estudio, contexto)) as { archivos: unknown[]; error?: string };
    expect(primero.archivos).toEqual([]);
    expect(primero.error).toContain("fila 3");
    expect(primero.error).toContain('"Promedio"');
    expect(primero.error).toContain('"Prov C"');
    expect(primero.error).toContain("PROMEDIO");
    // La fila 1 de capítulo no genera falsa alarma.
    expect(primero.error).not.toContain("fila 1");

    // Si repite igual, se entrega con aviso visible al equipo.
    const segundo = (await turno.generarExcel.execute!(estudio, contexto)) as { archivos: unknown[]; aviso?: string; error?: string };
    expect(segundo.error).toBeUndefined();
    expect(segundo.archivos).toHaveLength(1);
    expect(turno.conDescargas("Listo.")).toContain('"Promedio"');

    // Al cambiar la fórmula a PROMEDIO, sale limpio y con el total completo.
    const arreglado: LibroGuardado = {
      ...estudio,
      hojas: [{
        ...estudio.hojas[0],
        columnas: estudio.hojas[0].columnas.map((c) => (c.titulo === "Promedio" ? { ...c, formula: "PROMEDIO({Prov A}, {Prov B}, {Prov C})" } : c)),
      }],
    };
    const tercero = (await turno.generarExcel.execute!(arreglado, contexto)) as { archivos: unknown[]; aviso?: string; error?: string };
    expect(tercero.error).toBeUndefined();
    expect(tercero.aviso).toBeUndefined();
  });
});
