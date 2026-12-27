import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import type { Cronograma, EquipoCosteado, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { calcularPresupuesto } from "../domain/calculo";
import { certificadoPreciosUnitarios } from "./certificado";
import { libroCronograma } from "./excel-cronograma";
import { libroPresupuesto } from "./excel-presupuesto";

const archivo = async (nombre: string) => new Uint8Array(await readFile(path.join(process.cwd(), "test/archivos", nombre)));

const partida = (id: string, datos: Partial<PartidaPresupuesto> = {}): PartidaPresupuesto => ({
  id,
  concepto: `Ítem ${id}`,
  unidad: "Unidad",
  valorUnitario: 1_000_000,
  aplicaIva: true,
  flete: 0,
  cantidad: 3,
  cantidadEstimada: false,
  fuentePrecio: null,
  fuenteCantidad: null,
  ...datos,
});

const equipo = (n: number): EquipoCosteado => ({
  integrantes: Array.from({ length: n }, (_, i) => ({
    id: `e${i}`,
    rol: `Cargo ${i + 1}`,
    perfil: "Profesional con experiencia",
    dedicacion: i === 0 ? 1 : 0.5,
    valorMensual: 8_000_000 - i * 1_000_000,
    meses: 10 - i,
    fuente: null,
  })),
  factorMultiplicador: 1.8,
  logisticos: { concepto: "Viajes a las sedes", valorUnitario: 900_000, cantidad: 4 },
  porcentajeAdministracion: 0.12,
  porcentajeUtilidad: 0.08,
  fuente: null,
});

/** Más ítems e integrantes que las filas de la plantilla, un ítem sin IVA, uno con flete y uno sin precio. */
const presupuesto: Presupuesto = {
  componentes: [
    {
      id: "c1",
      nombre: "Dotación tecnológica de las sedes",
      partidas: Array.from({ length: 12 }, (_, i) =>
        partida(`p${i}`, {
          aplicaIva: i !== 2,
          flete: i === 3 ? 250_000 : 0,
          valorUnitario: i === 5 ? null : 1_000_000 + i * 10_000,
          concepto: i === 0 ? "Portátil con procesador de 8 núcleos, 16 GB de RAM y garantía de tres años en sitio" : `Ítem ${i}`,
        }),
      ),
    },
    { id: "c2", nombre: "Formación docente", partidas: [partida("q1", { unidad: "Taller", cantidad: 8 })] },
    { id: "c3", nombre: "Componente vacío", partidas: [] },
  ],
  gerencia: equipo(8),
  interventoria: equipo(9),
  polizas: { valor: 4_000_000, fuente: null },
  encargoFiduciario: { valorMensual: 3_500_000, meses: 12, fuente: null },
  porcentajeContingente: 0.05,
  fuenteContingente: null,
};

type Libro = XLSX.WorkBook;

/**
 * Evalúa las fórmulas del libro con lo que usan las plantillas: sumas, restas,
 * productos, divisiones, porcentajes, SUM de rangos y referencias a otras
 * hojas. Así se comprueba que cada fórmula apunta a las celdas correctas.
 */
function evaluador(libro: Libro) {
  const memo = new Map<string, number>();
  const celda = (hoja: string, ref: string): number => {
    const clave = `${hoja}!${ref}`;
    if (memo.has(clave)) return memo.get(clave)!;
    const c = libro.Sheets[hoja]?.[ref] as XLSX.CellObject | undefined;
    const valor = c?.f ? formula(hoja, c.f) : typeof c?.v === "number" ? c.v : 0;
    memo.set(clave, valor);
    return valor;
  };
  const formula = (hoja: string, f: string): number => {
    const js = f
      .replace(/SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)/g, (_, c1: string, f1: string, c2: string, f2: string) => {
        const partes: string[] = [];
        for (let fila = Number(f1); fila <= Number(f2); fila++) {
          for (let col = XLSX.utils.decode_col(c1); col <= XLSX.utils.decode_col(c2); col++) partes.push(`${XLSX.utils.encode_col(col)}${fila}`);
        }
        return `(${partes.join("+") || "0"})`;
      })
      .replace(/(?:'([^']+)'|([A-Za-zÀ-ÿ]+))!([A-Z]+\d+)/g, (_, citada: string, simple: string, ref: string) => `__h("${citada ?? simple}","${ref}")`)
      .replace(/(?<![\w"])([A-Z]+\d+)(?![\w"])/g, (_, ref: string) => `__h("${hoja}","${ref}")`)
      .replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
    return new Function("__h", `return ${js};`)(celda) as number;
  };
  return celda;
}

describe("libroPresupuesto", () => {
  it("escribe fórmulas que dan lo mismo que el cálculo, con más filas que la plantilla", async () => {
    const bytes = await libroPresupuesto(await archivo("plantilla-presupuesto.xlsx"), { nombre: "Dotación de sedes", presupuesto });
    const libro = XLSX.read(bytes, { cellFormula: true });
    const calculado = calcularPresupuesto(presupuesto);
    const valor = evaluador(libro);
    const hoja = libro.Sheets["Presupuesto final"];

    const filaDe = (texto: string) => {
      const ref = Object.keys(hoja).find((k) => !k.startsWith("!") && (hoja[k] as XLSX.CellObject).v === texto);
      if (!ref) throw new Error(`No está "${texto}"`);
      return XLSX.utils.decode_cell(ref).r + 1;
    };
    const total = filaDe("Total");
    expect(valor("Presupuesto final", `I${total}`)).toBeCloseTo(calculado.total, 2);
    // El valor guardado en la celda es el del cálculo, para quien no recalcula.
    expect((hoja[`I${total}`] as XLSX.CellObject).v).toBeCloseTo(calculado.total, 2);

    expect(valor("Presupuesto final", `I${filaDe("Subtotal Componente 1")}`)).toBeCloseTo(calculado.componentes[0].subtotal, 2);
    expect(valor("Presupuesto final", `I${filaDe("Subtotal Componente 3")}`)).toBe(0);
    expect(valor("Presupuesto final", `I${filaDe("Gastos financieros")}`)).toBeCloseTo(calculado.gmf, 2);
    expect(valor("Gerencia", `I${XLSX.utils.decode_range(libro.Sheets.Gerencia["!ref"]!).e.r + 1}`)).toBeCloseTo(calculado.gerencia!.total, 2);

    // Cada fórmula del libro da lo mismo que su valor guardado.
    for (const nombre of libro.SheetNames) {
      for (const [ref, c] of Object.entries(libro.Sheets[nombre])) {
        const cell = c as XLSX.CellObject;
        if (!ref.startsWith("!") && cell.f) expect(valor(nombre, ref), `${nombre}!${ref}`).toBeCloseTo(Number(cell.v), 2);
      }
    }

    // El título, los ítems y las celdas combinadas del componente.
    expect(hoja.A1.v).toBe("PRESUPUESTO OXI - DOTACIÓN DE SEDES");
    expect(hoja.C4.v).toContain("Portátil");
    expect(hoja.A4.v).toBe("Dotación tecnológica de las sedes");
    expect(hoja["!merges"]?.map((m) => XLSX.utils.encode_range(m))).toContain(`A4:A${filaDe("Subtotal Componente 1")}`);
    // El precio que falta queda vacío, no en cero.
    expect(hoja.E9).toBeUndefined();
  });

  it("con obra agrega el AIU, y sus fórmulas dan lo mismo que el cálculo", async () => {
    const conObra: Presupuesto = {
      ...presupuesto,
      componentes: [
        { id: "o1", nombre: "Obra", partidas: ["a", "b", "c", "d"].map((id) => partida(id, { aplicaIva: false, llevaAiu: id !== "c" })) },
        { id: "o2", nombre: "Drenaje", partidas: [partida("e", { aplicaIva: false, llevaAiu: true })] },
        presupuesto.componentes[1],
      ],
      aiu: { administracion: 0.2, imprevistos: 0.02, utilidad: 0.05, fuente: null },
    };
    const bytes = await libroPresupuesto(await archivo("plantilla-presupuesto.xlsx"), { nombre: "Vía", presupuesto: conObra });
    const libro = XLSX.read(bytes, { cellFormula: true });
    const hoja = libro.Sheets["Presupuesto final"];
    const valor = evaluador(libro);
    const calculado = calcularPresupuesto(conObra);
    const filaDe = (texto: string) => XLSX.utils.decode_cell(Object.keys(hoja).find((k) => !k.startsWith("!") && (hoja[k] as XLSX.CellObject).v === texto)!).r + 1;
    expect(valor("Presupuesto final", `I${filaDe("Subtotal AIU de la obra")}`)).toBeCloseTo(calculado.aiu!.total, 2);
    expect(valor("Presupuesto final", `I${filaDe("Total")}`)).toBeCloseTo(calculado.total, 2);
    // Ningún ítem repite número: la plantilla numera los transversales desde 3.
    const numeros = Object.keys(hoja).filter((k) => /^B\d+$/.test(k)).map((k) => String((hoja[k] as XLSX.CellObject).v)).filter((v) => /^\d+\.\d+\.?$/.test(v)).map((v) => v.replace(/\.$/, ""));
    expect(numeros).toContain("5.5");
    expect(new Set(numeros).size).toBe(numeros.length);
    for (const [ref, c] of Object.entries(hoja)) {
      const cell = c as XLSX.CellObject;
      if (!ref.startsWith("!") && cell.f) expect(valor("Presupuesto final", ref), ref).toBeCloseTo(Number(cell.v), 2);
    }
  });

  it("deja un libro que Excel abre sin reparar: sin cadena de cálculo y con recálculo al abrir", async () => {
    const zip = await JSZip.loadAsync(await libroPresupuesto(await archivo("plantilla-presupuesto.xlsx"), { nombre: "X", presupuesto }));
    expect(zip.file("xl/calcChain.xml")).toBeNull();
    expect(await zip.file("[Content_Types].xml")!.async("string")).not.toContain("calcChain");
    expect(await zip.file("xl/workbook.xml")!.async("string")).toContain('fullCalcOnLoad="1"');
    const hoja = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    // Las filas van en orden y sin fórmulas compartidas que apunten a filas viejas.
    const filas = [...hoja.matchAll(/<row r="(\d+)"/g)].map((m) => Number(m[1]));
    expect(filas).toEqual(filas.map((_, i) => i + 1));
    expect(hoja).not.toContain('t="shared"');
  });
});

describe("libroCronograma", () => {
  const cronograma: Cronograma = {
    actividades: [
      { id: "a", etapa: "preparacion", nombre: "Celebración contrato fiducia", responsable: "Contribuyente", inicio: 0, semanas: 2, componenteId: null, fuente: null },
      { id: "b", etapa: "gerencia", nombre: "Inicio contrato gerencia", responsable: "Gerencia", inicio: 4, semanas: 70, componenteId: null, fuente: null },
      { id: "c", etapa: "ejecucion", nombre: "Entrega de equipos", responsable: "Proveedor", inicio: 20, semanas: 6, componenteId: "c1", fuente: null },
      { id: "d", etapa: "cierre", nombre: "Liquidación", responsable: "Fiducia", inicio: 72, semanas: 2, componenteId: null, fuente: null },
    ],
  };

  it("pinta las semanas de cada actividad y agrega meses si el proyecto pasa de la plantilla", async () => {
    const bytes = await libroCronograma(await archivo("plantilla-cronograma.xlsx"), { cronograma });
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    const libro = XLSX.read(bytes);
    const hoja = libro.Sheets.Cronograma;

    // 74 semanas: 19 meses, hasta la columna de la semana 76.
    expect(hoja[`${XLSX.utils.encode_col(3 + 72)}2`]?.v).toBe("MES 18");
    const fila = (texto: string) => Number(Object.entries(hoja).find(([, c]) => (c as XLSX.CellObject).v === texto)![0].replace(/[A-Z]+/, ""));
    const estilo = (ref: string) => /<c r="[A-Z]+\d+" s="(\d+)"/.exec(xml.slice(xml.indexOf(`<c r="${ref}"`)))?.[1];

    const fiducia = fila("Celebración contrato fiducia");
    expect(estilo(`D${fiducia}`)).toBe(estilo(`E${fiducia}`));
    expect(estilo(`F${fiducia}`)).not.toBe(estilo(`D${fiducia}`));
    // El contrato de gerencia va en otro color que las demás actividades.
    const gerencia = fila("Inicio contrato gerencia");
    expect(estilo(`H${gerencia}`)).not.toBe(estilo(`D${fiducia}`));

    expect(Object.values(hoja).some((c) => (c as XLSX.CellObject).v === "PROYECTO (19 MESES)")).toBe(true);
    expect(Object.values(hoja).some((c) => (c as XLSX.CellObject).v === "ACTIVIDADES (2 MESES)")).toBe(true);
    // Las secciones van en el orden de la plantilla.
    expect(fila("PREPARACIÓN")).toBeLessThan(fila("GERENCIA DEL PROYECTO"));
    expect(fila("EJECUCIÓN DEL PROYECTO")).toBeLessThan(fila("CIERRE DEL PROYECTO"));
  });
});

describe("certificadoPreciosUnitarios", () => {
  it("lleva el proyecto, la alcaldía y la tabla con los precios que tienen valor", async () => {
    const bytes = await certificadoPreciosUnitarios(await archivo("certificado-precios-unitarios.docx"), {
      nombre: "Dotación de sedes",
      lugar: { departamento: "Risaralda", municipios: ["Pereira", "Dosquebradas"] },
      presupuesto,
      anio: 2026,
    });
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    const texto = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
    expect(texto).toContain("DEL MUNICIPIO DE PEREIRA");
    expect(texto).toContain("DOTACIÓN DE SEDES en los municipios de Pereira y Dosquebradas, Risaralda.");
    expect(texto).toContain("ALCALDÍA DE PEREIRA");
    expect(texto).toContain("de 2026.");
    expect(texto).not.toContain("PALESTINA");
    expect(texto).not.toContain("Mistrató");
    expect(xml.match(/<w:tbl>/g)).toHaveLength(1);
    // 12 ítems con precio (11 del primer componente, que tiene uno sin precio, y 1 del segundo), 8 de gerencia, 9 de interventoría y el encabezado.
    expect(xml.match(/<w:tr>/g)).toHaveLength(12 + 8 + 9 + 1);
    expect(texto).toContain("Gerencia. Cargo 1");
  });
});
