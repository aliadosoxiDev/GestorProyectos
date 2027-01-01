import { plano, type ColumnaCalculo, type Dato, type TipoColumna } from "./hoja-calculo";

/** Un solo punto con parte entera de 1 a 999 y tres decimales puede ser miles en Colombia. */
const ambiguo = (t: string) => /^-?[1-9]\d{0,2}\.\d{3}$/.test(t);

/** Serial de Excel en UTC, descontando el 29 de febrero ficticio de 1900. */
function fechaExcel(texto: string): number | null {
  const iso = texto.replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, (_, dia, mes, ano) => `${ano}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso < "1900-01-01") return null;
  const fecha = new Date(iso);
  if (!Number.isFinite(fecha.getTime()) || !fecha.toISOString().startsWith(iso)) return null;
  return fecha.getTime() / 86400000 + (iso < "1900-03-01" ? 25568 : 25569);
}

/** En las filas de Hugo el punto siempre es decimal. El porcentaje siempre lleva signo. */
export function datoExcel(texto: string, tipo: TipoColumna): number | null {
  const t = texto.trim();
  if (tipo === "texto") return null;
  if (tipo === "fecha") return fechaExcel(t);
  if (!/^-?\d+(?:\.\d+)?(?:\s*%)?$/.test(t) || t.endsWith("%") !== (tipo === "porcentaje")) return null;
  if (ambiguo(t)) return null;
  const n = Number(t.replace("%", ""));
  return Number.isFinite(n) ? tipo === "porcentaje" ? n / 100 : n : null;
}

type Hoja = { nombre: string; columnas: ColumnaCalculo[]; filas: string[][] };

export function celdaExcel(texto: string, c: ColumnaCalculo): Dato {
  if (!texto || c.formula) return null;
  const numero = datoExcel(texto, c.tipo);
  return numero === null ? { texto } : { numero };
}

function indicacion(t: string, tipo: TipoColumna) {
  if (tipo === "fecha") return "una fecha válida en AAAA-MM-DD o D/M/AAAA";
  if (tipo === "porcentaje") return "el porcentaje con el signo %, por ejemplo 2.5%";
  if (ambiguo(t)) return "las cifras sin punto si son miles o con un cero adicional si son decimales (para 1.250, escribe 1250 o 1.2500)";
  return "solo el número sin unidades ni separadores de miles y con punto decimal";
}

/** Una devolución para las primeras ocho celdas, aunque estén en hojas distintas. */
export function problemaDeDatos(hojas: Hoja[]) {
  const errores = new Map<string, string[]>();
  let cantidad = 0;
  const totales: string[] = [];
  for (const { nombre, columnas, filas } of hojas) {
    const anteriores = columnas.map(() => ({ suma: 0, cantidad: 0 }));
    let desde = 0;
    for (const [k, fila] of filas.entries()) {
      let total = false;
      const rotulo = fila.some((v, i) => columnas[i].tipo === "texto" && !/\b(marca|proveedor)\b/.test(plano(columnas[i].titulo)) &&
        /^(?:promedio(?: de cotizaciones)?|(?:gran |valor |sub ?)?total(?: general| final| (?:con|sin) (?:iva|aiu)| antes de iva| a pagar| del proyecto| de (?:bienes|servicios|equipos)| presupuesto| items| dotacion| costo directo| capitulo \d+)?)\s*[.:]?$/.test(plano(v)));
      // Sin rótulo, solo parece un total a mano si además deja vacía alguna columna que todas las filas de arriba llenan.
      const faltaColumna = k > desde && columnas.some((col, j) => !col.formula && !fila[j].trim() && filas.slice(desde, k).every((f) => f[j].trim() !== ""));
      for (const [i, c] of columnas.entries()) {
        const t = fila[i].trim();
        if (c.formula || c.tipo === "texto" || !/\d/.test(t)) continue;
        const n = datoExcel(t, c.tipo);
        const donde = `hoja "${nombre}", fila ${k + 1}, columna "${c.titulo}"`;
        if (n === null) {
          const como = indicacion(t, c.tipo);
          if (!errores.has(como)) errores.set(como, []);
          errores.get(como)!.push(`${donde} «${t}»`);
          if (++cantidad === 8) return mensaje(errores);
          continue;
        }
        if (c.tipo !== "numero" && c.tipo !== "pesos") continue;
        const a = anteriores[i];
        const coincide = c.tipo === "pesos" && n !== 0 && Math.abs(n - a.suma) <= Math.abs(n) * 1e-14;
        if (a.cantidad >= 2 && (rotulo || (coincide && faltaColumna))) {
          if (!total && totales.length < 8) totales.push(donde);
          total = true;
        }
        a.suma += n;
        a.cantidad++;
      }
      if (total) {
        anteriores.forEach((a) => { a.suma = a.cantidad = 0; });
        desde = k + 1;
      }
    }
  }
  if (errores.size) return mensaje(errores);
  return totales.length ? `Revisa el total o promedio escrito a mano en ${totales.join(". ")}. Usa "sumar" para el total o una columna por proveedor con PROMEDIO para el promedio.` : null;
}

function mensaje(errores: Map<string, string[]>) {
  return [...errores].map(([como, celdas]) => `${celdas.join(". ")}. Escribe ${como}.`).join(" ");
}
