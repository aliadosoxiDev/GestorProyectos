import type { CertificadoRedactado, FuenteCifra, NumeralCertificado, Presupuesto, TablaCertificado } from "@/db/schema";
import { calcularPresupuesto, directosIncompletos, partidaIncompleta, presupuestoIncompleto } from "@/features/presupuesto/domain/calculo";
import { pesos } from "@/features/presupuesto/domain/pesos";
import { claveEncabezado } from "@/lib/libros";
import type { TablaFija } from "./tablas-fijas";

const POR_LLENAR = "[$ ]";
const COLUMNAS = ["Componente", "Referencia de precio", "Valor"];

/** La referencia que sustenta un precio. Una cifra que estimó Hugo no sustenta un precio de mercado. */
const referencia = (f: FuenteCifra | null) => (f && (f.origen === "expediente" || f.origen === "equipo") ? (f.referencia?.trim().replace(/\.+$/, "") ?? "") : "");

/** La tabla de precios por componente con el presupuesto armado: sus valores son los que calcula el código, y lo incompleto va por llenar. */
export function tablaDePrecios(presupuesto: Presupuesto): TablaFija {
  const calculado = calcularPresupuesto(presupuesto);
  const incompleto = presupuestoIncompleto(presupuesto);
  const sinDirectos = directosIncompletos(presupuesto);
  const filas = presupuesto.componentes.map((c, i) => {
    const referencias = [...new Set(c.partidas.map((p) => referencia(p.fuentePrecio)))];
    const sustentadas = referencias.filter(Boolean);
    const faltan = sustentadas.length < referencias.length || !sustentadas.length;
    return [
      c.nombre,
      [...sustentadas, ...(faltan ? ["[acuerdo marco o cotizaciones]"] : [])].join(", "),
      c.partidas.some(partidaIncompleta) || !c.partidas.length ? POR_LLENAR : pesos(calculado.componentes[i].subtotal),
    ];
  });
  return {
    numeral: "Precios de mercado de la región",
    patron: /precio/,
    tabla: {
      columnas: COLUMNAS,
      filas: [
        ...filas,
        ...(calculado.aiu
          ? [["Administración, imprevistos y utilidad de la obra (AIU)", referencia(presupuesto.aiu?.fuente ?? null) || "[análisis del AIU]", sinDirectos ? POR_LLENAR : pesos(calculado.aiu.total)]]
          : []),
        [
          "Costos de Obras por Impuestos (gerencia, interventoría, fiducia y demás de la Tabla 3 del Manual Operativo)",
          "Tabla 3 del Manual Operativo OXI-R",
          incompleto || sinDirectos ? POR_LLENAR : pesos(calculado.total - calculado.costosDirectos),
        ],
        ["Total", "", incompleto ? POR_LLENAR : pesos(calculado.total)],
      ],
    },
  };
}

const DE_VALOR = /^(valor|precio|total|subtotal|costo|monto|importe)/;

/** Una celda que solo trae una cifra de dinero, sin importar cómo se llame su columna. */
const CIFRA_DE_DINERO = /^\s*(\$\s*\d[\d.,]*|\d{1,3}([.,]\d{3})+([.,]\d+)?)\s*(cop|pesos)?\s*$/i;

/** Una tabla por componente que sí nombra los componentes. */
const esDePrecios = (t: TablaCertificado | null) => Boolean(t && t.filas.some((f) => /\p{L}{3}/u.test(f[0] ?? "") && !/^total\b/i.test(f[0])) && t.columnas.some((c) => /^componente/.test(claveEncabezado(c))));

/**
 * Sin presupuesto armado, Hugo pone los componentes y las referencias que
 * encontró, y los valores quedan por llenar: el expediente puede traer varios
 * sin conciliar y la entidad certificaría uno que no es.
 */
export function valoresPorLlenar(numerales: readonly NumeralCertificado[]): NumeralCertificado[] {
  return numerales.map((n) => {
    if (!n.tabla || !esDePrecios(n.tabla)) return n;
    const deValor = n.tabla.columnas.map((c) => DE_VALOR.test(claveEncabezado(c)));
    const filas = n.tabla.filas.map((f) => f.map((v, i) => (deValor[i] || CIFRA_DE_DINERO.test(v) ? POR_LLENAR : v)));
    if (!filas.some((f) => /^total\b/.test(claveEncabezado(f[0])))) filas.push(n.tabla.columnas.map((_, i) => (i === 0 ? "Total" : deValor[i] ? POR_LLENAR : "")));
    return { ...n, tabla: { ...n.tabla, filas } };
  });
}

/** Un certificado de precios sin la tabla por componente no certifica ningún precio. */
export const sinTablaDePrecios = (c: Pick<CertificadoRedactado, "numerales">): string[] =>
  c.numerales.some((n) => esDePrecios(n.tabla))
    ? []
    : [`Falta la tabla de precios por componente. Escríbela en el campo tabla del numeral 1, con las columnas ${COLUMNAS.join(", ")}, una fila por componente y una con los costos de Obras por Impuestos. Quita las tablas de sedes.`];

/** Lo que Hugo sabe de la tabla cuando no hay presupuesto armado. */
export const TEXTO_SIN_PRESUPUESTO = `=== LA TABLA DE PRECIOS ===
No hay presupuesto armado. Escribe tú en el campo tabla del numeral 1 las columnas ${COLUMNAS.join(", ")}: una fila por componente del proyecto con la referencia de precio que trae el expediente (el acuerdo marco o las cotizaciones por su nombre), y una con los costos de Obras por Impuestos. El código deja la columna Valor por llenar: no des valores en el texto que se firma. Los que trae el expediente sin conciliar van en la nota. No agregues tablas de sedes ni otros numerales.`;
