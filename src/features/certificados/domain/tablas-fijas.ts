import type { NumeralCertificado, TablaCertificado, TablaDeDatos } from "@/db/schema";
import { claveEncabezado } from "@/lib/libros";
import { type TablaAnexo } from "./anexo";
import { columnasSedes, consolidar } from "./consolidar";
import { conCuerpo } from "./forma";
import { armarTablaDeDatos } from "./tablas";

/** Una tabla que siempre lleva el certificado y que el código arma con el anexo, con el numeral donde va. */
export type TablaFija = { numeral: string; patron: RegExp; tabla: TablaCertificado };

const formato = new Intl.NumberFormat("es-CO");

function columnas(anexo: Pick<TablaAnexo, "columnas">) {
  const nombres = anexo.columnas.map((c) => claveEncabezado(c).replaceAll("_", " "));
  return {
    ...columnasSedes(anexo),
    institucion: nombres.findIndex((c) => /^(nombre (de (la )?|del )?)?(institucion|establecimiento)/.test(c)),
    daneInstitucion: nombres.findIndex((c) => /^(codigo )?dane (de (la )?|del )?(institucion|establecimiento)/.test(c)),
    sede: nombres.findIndex((c) => /^(nombre (de (la )?)?)?sede( educativa)?$/.test(c)),
    zona: nombres.findIndex((c) => /^zona$/.test(c)),
  };
}

/** El código DANE de cada municipio: el que más se repite en sus sedes, porque una sede puede traer el del municipio vecino. */
function daneDeMunicipios(anexo: TablaAnexo) {
  const { municipio, dane } = columnas(anexo);
  const cuentas = new Map<string, Map<string, number>>();
  for (const f of anexo.filas) {
    const codigo = String(f[dane] ?? "").trim();
    if (!/^\d{12}$/.test(codigo)) continue;
    const cuenta = cuentas.get(claveEncabezado(f[municipio])) ?? new Map<string, number>();
    cuenta.set(codigo.slice(1, 6), (cuenta.get(codigo.slice(1, 6)) ?? 0) + 1);
    cuentas.set(claveEncabezado(f[municipio]), cuenta);
  }
  return (nombre: string) => [...(cuentas.get(claveEncabezado(nombre)) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "[ ]";
}

function deAfectacion(anexo: TablaAnexo): TablaFija[] {
  const { municipio, dane, estado, uso } = columnas(anexo);
  if (municipio < 0 || dane < 0) return [];
  const { titulos, resumen, totales } = consolidar(anexo, []);
  const filas = [...resumen, ["Total", ...totales]];
  const cual = (titulo: string) => titulos.indexOf(titulo);
  const celda = (v: string | number) => (typeof v === "number" ? formato.format(v) : v);
  const codigo = daneDeMunicipios(anexo);
  const matricula = cual("Matrícula");
  const ambito: TablaFija = {
    numeral: "Ámbito territorial",
    patron: /ambito territorial/,
    tabla: {
      columnas: ["Municipio", "Código DANE", "Sedes del proyecto", ...(matricula >= 0 ? ["Matrícula"] : []), "En el ámbito del Decreto 1261 de 2026"],
      filas: filas.map((f, i) => {
        const total = i === filas.length - 1;
        return [celda(f[0]), total ? "" : codigo(String(f[0])), celda(f[1]), ...(matricula >= 0 ? [celda(f[matricula])] : []), total ? "" : "[Sí]"];
      }),
    },
  };
  if (estado < 0 && uso < 0) return [ambito];
  // "Otro estado" solo sale si el anexo trae un estado que no se reconoce.
  const van = titulos.flatMap((t, i) => (t === "Matrícula" || (t === "Otro estado" && !totales[i - 1]) ? [] : [i]));
  return [
    ambito,
    {
      numeral: "Diagnóstico de los daños",
      patron: /diagnostico/,
      tabla: { columnas: van.map((i) => titulos[i]), filas: filas.map((f) => van.map((i) => celda(f[i]))) },
    },
  ];
}

function dePlaneacion(anexo: TablaAnexo): TablaFija[] {
  const { municipio } = columnas(anexo);
  if (municipio < 0) return [];
  const { resumen } = consolidar(anexo, []);
  return [
    {
      numeral: "Uso del suelo",
      patron: /uso del suelo/,
      tabla: {
        columnas: ["Municipio", "Instrumento de ordenamiento", "Acto de adopción", "Sedes"],
        filas: resumen.map((f) => [String(f[0]), "[POT, PBOT o EOT]", "[Acuerdo No. ___ de ___]", formato.format(Number(f[1]))]),
      },
    },
  ];
}

function deLaSecretaria(anexo: TablaAnexo): TablaFija[] {
  const c = columnas(anexo);
  if (c.municipio < 0 || c.institucion < 0) return [];
  const col = (i: number) => anexo.columnas[i];
  const valor = (titulo: string, i: number) => (i >= 0 ? [{ tipo: "valor" as const, titulo, columna: col(i), valores: null }] : []);
  const base = [...valor("Municipio", c.municipio), ...valor("Establecimiento educativo", c.institucion)];
  const vacia = (titulo: string) => ({ tipo: "vacia" as const, titulo, columna: null, valores: null });
  const armar = (columnasTabla: TablaDeDatos["columnas"]) => {
    const tabla = armarTablaDeDatos(anexo, { origen: null, filtro: [], agruparPor: [col(c.municipio), col(c.institucion)], ordenarPor: [], columnas: columnasTabla, total: true }, "");
    return "error" in tabla ? null : { columnas: tabla.columnas, filas: tabla.filas };
  };
  const existencia = armar([
    ...base,
    ...valor("Código DANE del establecimiento", c.daneInstitucion),
    { tipo: "contar", titulo: "Sedes del proyecto", columna: null, valores: null },
    ...(c.zona >= 0
      ? [
          { tipo: "contarSi" as const, titulo: "Urbanas", columna: col(c.zona), valores: ["Urbana", "Urbano"] },
          { tipo: "contarSi" as const, titulo: "Rurales", columna: col(c.zona), valores: ["Rural"] },
        ]
      : []),
    ...(c.matricula >= 0 ? [{ tipo: "sumar" as const, titulo: "Matrícula", columna: col(c.matricula), valores: null }] : []),
  ]);
  const planta = armar([...base, vacia("Docentes de aula activos"), vacia("Directivos docentes")]);
  return [
    ...(existencia ? [{ numeral: "Existencia y funcionamiento", patron: /existencia/, tabla: existencia }] : []),
    ...(planta ? [{ numeral: "Planta de personal", patron: /planta/, tabla: planta }] : []),
  ];
}

/**
 * Las tablas que el código pone en cada tipo con las filas del anexo, para
 * que no dependan de cómo las arme el modelo. Vacío si el anexo no trae las
 * columnas: ahí las arma Hugo.
 */
export function tablasFijas(tipo: string, anexo: TablaAnexo): TablaFija[] {
  if (tipo === "afectacion") return deAfectacion(anexo);
  if (tipo === "planeacion") return dePlaneacion(anexo);
  if (tipo === "sectorial") return deLaSecretaria(anexo);
  return [];
}

const PREFIJO_NUMERAL = /^\s*(\d+(\.\d+)*[.)]?\s+|(primer|segund|tercer|cuart|quint|sext|s[eé]ptim|octav|noven|d[eé]cim)[oa][.:]?\s+)/i;

/**
 * Pone cada tabla fija en su numeral, en lugar de la que haya traído el
 * modelo. Si Hugo le cambió el título, va por el orden de los numerales del
 * tipo (`esperados`) y recupera su título. Solo si están todos y ese lugar no
 * es de otro numeral conocido: si no, la tabla queda sin poner.
 */
export function ponerTablasFijas(numerales: readonly NumeralCertificado[], fijas: readonly TablaFija[], esperados: readonly string[] = []): NumeralCertificado[] {
  const lista = [...numerales];
  const propios = lista.flatMap((n, i) => (!n.seccion && (n.titulo.trim() || conCuerpo(n)) ? [i] : []));
  const esConocido = (titulo: string) => fijas.some((f) => f.patron.test(claveEncabezado(titulo))) || esperados.some((e) => claveEncabezado(titulo).includes(claveEncabezado(e)));
  for (const { numeral, patron, tabla } of fijas) {
    const i = lista.findIndex((n) => patron.test(claveEncabezado(n.titulo)));
    if (i >= 0) {
      lista[i] = { ...lista[i], tabla, tablaDeDatos: null };
      continue;
    }
    const lugar = propios.length === esperados.length ? propios[esperados.indexOf(numeral)] : undefined;
    if (lugar === undefined || esConocido(lista[lugar].titulo)) continue;
    const prefijo = lista[lugar].titulo.match(PREFIJO_NUMERAL)?.[0].trim();
    lista[lugar] = { ...lista[lugar], titulo: prefijo ? `${prefijo} ${numeral}` : numeral, tabla, tablaDeDatos: null };
  }
  return lista;
}

/** Las tablas fijas que no encontraron su numeral: sin ellas el documento saldría con las cifras del modelo o sin tabla. */
export const fijasSinPoner = (numerales: readonly NumeralCertificado[], fijas: readonly TablaFija[]): string[] =>
  fijas
    .filter((f) => !numerales.some((n) => f.patron.test(claveEncabezado(n.titulo))))
    .map((f) => `Falta el numeral "${f.numeral}", donde el código pone su tabla. Escríbelo con ese título y deja tabla y tablaDeDatos en null.`);

/** Las demás tablas por municipio de un documento con tablas fijas: repiten sus cifras, y a veces las contradicen. En el de precios no va ninguna. */
export function tablasDeMas(numerales: readonly NumeralCertificado[], fijas: readonly TablaFija[], tipo = ""): string[] {
  if (!fijas.length && tipo !== "precios") return [];
  return numerales.flatMap((n) => {
    if (!n.tabla?.columnas.some((c) => /^municipio\b/.test(claveEncabezado(c))) || fijas.some((f) => f.tabla === n.tabla || f.patron.test(claveEncabezado(n.titulo)))) return [];
    return [`"${n.titulo.trim() || "Un numeral sin título"}" trae otra tabla por municipio. No va en este documento: quítala y deja en el texto las cifras que hagan falta.`];
  });
}

export type SedesConRestriccion = { concepto: "No habitable" | "Uso restringido"; sedes: string[] }[];

/** Las sedes que el anexo marca como no habitables o de uso restringido, con su código. Null si no trae la habitabilidad. */
export function sedesConRestriccion(anexo: TablaAnexo, ambito: string): SedesConRestriccion | null {
  const { municipio, uso, sede, dane, institucion } = columnas(anexo);
  if (uso < 0 || sede < 0) return null;
  const filas = ambito ? anexo.filas.filter((f) => claveEncabezado(f[municipio]) === claveEncabezado(ambito)) : anexo.filas;
  const nombre = (f: TablaAnexo["filas"][number]) => {
    const detalle = [...(ambito ? [] : [f[municipio]]), f[institucion], f[dane]].map((v) => String(v ?? "").trim()).filter(Boolean);
    return `${String(f[sede] ?? "").trim()}${detalle.length ? ` (${detalle.join(", ")})` : ""}`;
  };
  return (["No habitable", "Uso restringido"] as const).map((concepto) => ({
    concepto,
    sedes: filas.filter((f) => claveEncabezado(f[uso]).startsWith(claveEncabezado(concepto))).map(nombre),
  }));
}

/** Más nombres que estos no se leen en un recuadro: se da la cifra y se remite al anexo. */
const MAX_NOMBRES = 20;

/** La lista de sedes con restricción como va al final de la nota para la entidad. */
export function notaDeRestricciones(lista: SedesConRestriccion): string {
  const partes = lista.map(({ concepto, sedes }) => {
    if (!sedes.length) return `${concepto}: ninguna.`;
    return `${concepto} (${sedes.length}): ${sedes.length > MAX_NOMBRES ? "están en el anexo" : sedes.join(", ")}.`;
  });
  return `Sedes con restricción después del sismo, según el anexo. ${partes.join(" ")}`;
}

/** Lo que Hugo necesita saber de lo que pone el código, para que su texto use las mismas cifras. */
export function textoFijas(fijas: readonly TablaFija[], restricciones: SedesConRestriccion | null): string {
  const partes = fijas.map(({ numeral, tabla }) => `Numeral "${numeral}":\n${[tabla.columnas, ...tabla.filas].map((f) => f.join(" | ")).join("\n")}`);
  if (restricciones) partes.push(`${notaDeRestricciones(restricciones)} Esta lista ya sale al final de la nota para la entidad: no la anuncies ni nombres tú esas sedes.`);
  if (!partes.length) return "";
  return `=== LO QUE PONE EL CÓDIGO ===\nEstas tablas ya están armadas con los datos del proyecto y el código las pone en su numeral. Esto prevalece sobre la guía: no las armes ni las escribas, deja tabla y tablaDeDatos en null en esos numerales, no agregues otras tablas por municipio y usa sus cifras en el texto.\n\n${partes.join("\n\n")}`;
}
