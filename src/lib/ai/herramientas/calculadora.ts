import "server-only";
import { tool } from "ai";
import { z } from "zod";

/**
 * Calculadora para los agentes. Un modelo de lenguaje suma, divide y saca
 * porcentajes de memoria y con cifras grandes (costos, población, metas por
 * habitante) se equivoca sin avisar. Con esta herramienta la cuenta la hace el
 * código y el modelo solo escribe la expresión. Viene de la calculadora del
 * chat de Licitarus.
 */

/** Cuentas por llamada. */
export const MAX_EXPRESIONES = 40;

/**
 * Evalúa una expresión aritmética: números con punto decimal y sin separador
 * de miles, + - * / ^, paréntesis y "%" como sufijo (15% = 0.15). Sin `eval`:
 * un parser de descenso recursivo que solo conoce esto, así que un texto raro
 * da error en vez de ejecutarse.
 */
export function evaluar(expresion: string): number {
  const s = expresion.replace(/\s+/g, "");
  let i = 0;

  const error = (motivo: string): never => {
    throw new Error(`${motivo} en la posición ${i + 1} de "${expresion}"`);
  };

  const porcentaje = (n: number) => {
    if (s[i] !== "%") return n;
    i++;
    return n / 100;
  };

  function numero(): number {
    const m = /^\d+(?:\.\d+)?/.exec(s.slice(i));
    if (!m) return error("Se esperaba un número");
    i += m[0].length;
    return porcentaje(Number(m[0]));
  }

  function primario(): number {
    if (s[i] === "-") {
      i++;
      return -primario();
    }
    if (s[i] === "+") {
      i++;
      return primario();
    }
    if (s[i] === "(") {
      i++;
      const v = suma();
      if (s[i] !== ")") error("Falta cerrar un paréntesis");
      i++;
      return porcentaje(v);
    }
    return numero();
  }

  function potencia(): number {
    const base = primario();
    if (s[i] !== "^") return base;
    i++;
    return base ** potencia();
  }

  function producto(): number {
    let v = potencia();
    while (s[i] === "*" || s[i] === "/") {
      const op = s[i++];
      const d = potencia();
      if (op === "/" && d === 0) error("División por cero");
      v = op === "*" ? v * d : v / d;
    }
    return v;
  }

  function suma(): number {
    let v = producto();
    while (s[i] === "+" || s[i] === "-") {
      const op = s[i++];
      const d = producto();
      v = op === "+" ? v + d : v - d;
    }
    return v;
  }

  if (!s) error("Expresión vacía");
  const v = suma();
  if (i < s.length) error(`Sobra "${s.slice(i)}"`);
  if (!Number.isFinite(v)) error("El resultado no es un número finito");
  return v;
}

const redondear = (n: number) => Math.round(n * 100) / 100;

export type ResultadoCuenta =
  | { etiqueta: string; expresion: string; resultado: number; legible: string }
  | { etiqueta: string; expresion: string; error: string };

/**
 * Resuelve las cuentas en orden. Una puede usar el resultado de una anterior
 * con su etiqueta entre llaves: `{costo total} / {beneficiarios}`. Una cuenta
 * mala deja su error en su fila y no tumba las demás.
 */
export function resolverCuentas(expresiones: { etiqueta: string; expresion: string }[]): ResultadoCuenta[] {
  const valores = new Map<string, number>();
  return expresiones.map(({ etiqueta, expresion }) => {
    try {
      const sustituida = expresion.replace(/\{([^}]+)\}/g, (_, nombre: string) => {
        const v = valores.get(nombre.trim());
        if (v === undefined) throw new Error(`No hay una cuenta anterior llamada {${nombre.trim()}}`);
        return `(${v})`;
      });
      const v = evaluar(sustituida);
      valores.set(etiqueta.trim(), v);
      return { etiqueta, expresion, resultado: redondear(v), legible: v.toLocaleString("es-CO", { maximumFractionDigits: 2 }) };
    } catch (e) {
      return { etiqueta, expresion, error: e instanceof Error ? e.message : String(e) };
    }
  });
}

export const herramientaCalcular = tool({
  description:
    "Calculadora exacta. Úsala para toda cuenta que vayas a reportar o poner en la ficha (sumas, restas, multiplicaciones, divisiones, porcentajes, costo por beneficiario, totales por producto): nunca calcules de memoria. " +
    "Recibe una o varias cuentas con etiqueta. Escribe los números sin separador de miles y con punto decimal (5150750279.5, no 5.150.750.279,50). " +
    "Admite + - * / ^, paréntesis y % (30% = 0.3). Una cuenta puede usar el resultado de una anterior con su etiqueta entre llaves: {costo total}.",
  inputSchema: z.object({
    expresiones: z
      .array(
        z.object({
          etiqueta: z.string().describe("Nombre corto del resultado en español, por ejemplo 'costo total' o 'costo por estudiante'."),
          expresion: z.string().describe("La cuenta, por ejemplo '1250000000 * 8%' o '{costo total} / 340'."),
        }),
      )
      .min(1)
      .max(MAX_EXPRESIONES),
  }),
  execute: async ({ expresiones }) => ({ resultados: resolverCuentas(expresiones) }),
});
