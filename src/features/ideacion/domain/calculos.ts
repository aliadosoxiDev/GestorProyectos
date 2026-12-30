import type { CalculoIdea } from "@/db/schema";

/** Un documento del expediente con la versión que se leyó. */
type Documento = { nombre: string; versionId: string };
type Llamada = { toolName: string; input?: unknown; output?: unknown };

/** Herramientas que cuentan y suman en código. */
const CALCULAN = new Set(["calcularTablasExpediente", "cruzarTablasExpediente", "calcular", "ejecutarCodigo", "cotizarSimulador"]);
const MAX_CIFRAS_CALCULO = 300;
/** Cálculos que se guardan por idea: los más recientes. */
export const MAX_CALCULOS = 60;
const MAX_OPERACION = 600;

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Los números de más de un dígito que devolvió la herramienta, primero los del total. */
function cifrasDe(output: unknown): string[] {
  const cifras = new Set<string>();
  const recorrer = (v: unknown) => {
    if (typeof v === "number") {
      if (Number.isFinite(v) && String(v).replace(/\D/g, "").replace(/^0+/, "").length > 1) cifras.add(String(v));
    } else if (Array.isArray(v)) v.forEach(recorrer);
    else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => k !== "pagina" && recorrer(x));
  };
  recorrer(objeto(output).total);
  recorrer(output);
  return [...cifras].slice(0, MAX_CIFRAS_CALCULO);
}

/** Con más números que estos, el código imprimió filas para mirarlas, no un resultado. */
const MAX_CIFRAS_CODIGO = 60;
/** Un número suelto como lo imprime Python. No los códigos (D0730) ni las fechas (2026-12-23). */
const NUMERO_IMPRESO = /(?<![\p{L}\p{N}_.,/-])\d+(?:,\d{3})*(?:\.\d+)?(?![\p{L}\p{N}_/-]|[.,]\d)/gu;
/** Más largo que esto es un código DANE, no una cantidad. */
const MAX_DIGITOS = 11;

/**
 * Las cifras que calculó un script. Una que ya venía escrita en el código no
 * cuenta: imprimir un número no lo respalda.
 */
function cifrasDeCodigo({ input, output }: Llamada): string[] {
  const { salida, error } = objeto(output);
  if (error || typeof salida !== "string") return [];
  const numeros = (texto: string) => [...texto.matchAll(NUMERO_IMPRESO)].map((m) => String(Number(m[0].replaceAll(",", ""))));
  const escritos = new Set((String(objeto(input).codigo ?? "").match(/\d[\d_.,]*/g) ?? []).flatMap((n) => {
    const limpio = n.replace(/[.,]+$/, "");
    return [String(Number(limpio.replace(/[_,]/g, ""))), String(Number(limpio.replace(/[_.,]/g, "")))];
  }));
  const cifras = [...new Set(numeros(salida))].filter((n) => {
    const largo = n.replace(/\D/g, "").replace(/^0+/, "").length;
    return largo > 1 && largo <= MAX_DIGITOS + (n.includes(".") ? 10 : 0) && !escritos.has(n);
  });
  return cifras.length <= MAX_CIFRAS_CODIGO ? cifras : [];
}

/**
 * Los números que se escribieron para llegar a cada resultado de la
 * calculadora, también los de las cuentas que usa entre llaves. Una resta
 * siempre da bien: lo que respalda la cifra es de dónde salen sus números.
 */
function operandosDe({ output }: Llamada): Record<string, string[]> {
  const { resultados } = objeto(output);
  const porEtiqueta = new Map<string, string[]>();
  const porCifra = new Map<string, string[]>();
  for (const r of Array.isArray(resultados) ? resultados.map(objeto) : []) {
    if (typeof r.resultado !== "number") continue;
    const expresion = String(r.expresion);
    const usados = [...expresion.matchAll(/\{([^}]+)\}/g)].flatMap((m) => porEtiqueta.get(m[1].trim()) ?? []);
    const propios = expresion.replace(/\{[^}]+\}/g, " ").match(/\d+(?:\.\d+)?/g) ?? [];
    const operandos = [...new Set([...usados, ...propios.map((n) => String(Number(n)))])];
    porEtiqueta.set(String(r.etiqueta).trim(), operandos);
    porCifra.set(String(r.resultado), operandos);
  }
  return Object.fromEntries(porCifra);
}

/** Los documentos que entraron en la cuenta, según lo que devolvió la herramienta. */
function documentosDe(output: unknown): string[] {
  const { documentos, documentosA, documentosB } = objeto(output);
  const deTablas = Array.isArray(documentos) ? textos(documentos.map((d) => objeto(d).documento)) : [];
  return [...new Set([...deTablas, ...textos(documentosA), ...textos(documentosB)])];
}

/** Lo que se pidió calcular, en una línea que el validador pueda revisar. */
function operacionDe({ toolName, input }: Llamada): string {
  const { expresiones, proposito, codigo } = objeto(input);
  const texto =
    toolName === "ejecutarCodigo" ? `${String(proposito)}\n${String(codigo)}` :
    toolName === "calcular" && Array.isArray(expresiones)
      ? expresiones.map((e) => `${String(objeto(e).etiqueta)} = ${String(objeto(e).expresion)}`).join(", ")
      : JSON.stringify(input ?? {});
  return texto.slice(0, MAX_OPERACION);
}

/**
 * Los cálculos que hicieron las herramientas. Una suma sobre un filtro o un
 * cruce (los estudiantes de las 137 sedes habitables) no está escrita en
 * ningún documento, y el validador la señalaba como no respaldada.
 */
export function calculosDeLlamadas(llamadas: readonly Llamada[], expediente: readonly Documento[]): CalculoIdea[] {
  return llamadas.flatMap((l) => {
    if (!CALCULAN.has(l.toolName)) return [];
    const cifras = l.toolName === "ejecutarCodigo" ? cifrasDeCodigo(l) : cifrasDe(l.output);
    if (!cifras.length) return [];
    const documentos = documentosDe(l.output);
    const versiones = expediente.filter((d) => documentos.includes(d.nombre)).map((d) => d.versionId);
    return [{ herramienta: l.toolName, operacion: operacionDe(l), documentos, versiones, cifras, ...(l.toolName === "calcular" && { operandos: operandosDe(l) }) }];
  });
}

/** Suma cálculos nuevos a los guardados. Repetir una operación reemplaza su resultado. */
export function sumarCalculos(previos: readonly CalculoIdea[], nuevos: readonly CalculoIdea[]): CalculoIdea[] {
  const porOperacion = new Map<string, CalculoIdea>();
  for (const c of [...previos, ...nuevos]) {
    const clave = `${c.herramienta}\u0000${c.operacion}`;
    porOperacion.delete(clave);
    porOperacion.set(clave, c);
  }
  return [...porOperacion.values()].slice(-MAX_CALCULOS);
}

/** Los cálculos que siguen valiendo: si un documento se quitó o cambió de versión, su cuenta ya no respalda nada. */
export function calculosVigentes(calculos: readonly CalculoIdea[], expediente: readonly Documento[]): CalculoIdea[] {
  const actuales = new Set(expediente.map((d) => d.versionId));
  return calculos.filter((c) => c.versiones.every((v) => actuales.has(v)));
}
