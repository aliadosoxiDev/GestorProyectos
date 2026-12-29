import type { CruceActivos, FuenteCruce, NumeralCertificado, UnidadAnexo } from "@/db/schema";
import { GENERICAS } from "@/features/expediente/domain/cruce-tablas";
import { claveEncabezado, fuenteDeLibro, type Hoja, type Valor } from "@/lib/libros";
import { type TablaAnexo } from "./anexo";
import { columnaDane, columnasSedes } from "./consolidar";

/** El dato de cada fila del anexo, por su posición. */
export type DatosPorFila = ReadonlyMap<number, string | number>;
export type CruceHecho = { cruce: CruceActivos; datos: DatosPorFila };

const titulo = (t: string) => claveEncabezado(t).replaceAll("_", " ");

const UNIDADES: { patron: RegExp; unidad: UnidadAnexo }[] = [
  { patron: /\bsedes?\b/, unidad: { uno: "sede", varios: "sedes", femenino: true } },
  { patron: /\bpredios?\b/, unidad: { uno: "predio", varios: "predios", femenino: false } },
  { patron: /\btramos?\b/, unidad: { uno: "tramo", varios: "tramos", femenino: false } },
  { patron: /\bviviendas?\b/, unidad: { uno: "vivienda", varios: "viviendas", femenino: true } },
];

/** Cómo llamar a las filas del anexo según sus columnas. */
export const unidadDe = (columnas: readonly string[]): UnidadAnexo =>
  UNIDADES.find((u) => columnas.some((c) => u.patron.test(titulo(c))))?.unidad ?? { uno: "activo", varios: "activos", femenino: false };

/** "las sedes", "los predios". */
export const losActivos = (u: UnidadAnexo) => `${u.femenino ? "las" : "los"} ${u.varios}`;

/** El mismo código escrito como número, con guiones o sin los ceros de adelante, que Excel quita. */
const normalCodigo = (v: Valor) => claveEncabezado(v).replace(/\.0+$/, "").replace(/[\s.\-_/]/g, "").replace(/^0+/, "");

/** El tipo de activo, que un cuadro escribe y otro no. "Hospital" no está: distingue el hospital del puesto de salud del mismo pueblo. */
const DE_TIPO = new Set("acueducto sistema predio lote finca vereda puesto salud".split(" "));

/** El nombre sin tildes, signos ni las palabras que un cuadro escribe y otro no. */
function normalNombre(v: Valor) {
  const palabras = claveEncabezado(v).replace(/[^\p{L}\d]+/gu, " ").trim().split(" ").filter(Boolean);
  const propias = palabras.filter((p) => !GENERICAS.has(p) && !DE_TIPO.has(p));
  return (propias.length ? propias : palabras).join(" ");
}

const MIN_CODIGO = 4;

/** Si los valores son códigos: con cifras en su mayoría y del largo de un identificador. */
function sonCodigos(valores: readonly Valor[]) {
  const llenos = valores.map(normalCodigo).filter(Boolean);
  const codigos = llenos.filter((v) => v.length >= MIN_CODIGO && (v.match(/\d/g)?.length ?? 0) >= v.length / 2);
  return llenos.length > 0 && codigos.length >= llenos.length * 0.9;
}

/** La fila como una sola clave, o null si le falta alguna parte. */
function claveDe(partes: readonly Valor[], porCodigo: boolean) {
  const normales = partes.map(porCodigo ? normalCodigo : normalNombre);
  return normales.every(Boolean) ? normales.join("|") : null;
}

/** Lo que en una matriz quiere decir que no hay dato. */
const SIN_DATO = /^(0+([.,]0+)?|no|n\/?a|no aplica|ningun[oa]?|sin (dato|datos|informacion|intervencion|intervenciones)|[-.]+)$/;

/** El valor legible, o null si la celda dice que no hay. "EDUR_ REGALIAS" queda en "EDUR REGALIAS". */
function datoDe(v: Valor): string | number | null {
  if (typeof v === "number") return v === 0 ? null : v;
  const texto = (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "")).replace(/[\s_\u003b–—]+/g, " ").replace(/[[\]]/g, "").trim();
  if (!texto || SIN_DATO.test(claveEncabezado(texto))) return null;
  return /^\d+$/.test(texto) && texto.length < 10 ? Number(texto) : texto;
}

const MAX_VALORES = 8;

const posicionDe = (columnas: readonly string[], nombre: string) => columnas.findIndex((c) => claveEncabezado(c) === claveEncabezado(nombre));

/**
 * Busca cada fila del anexo en otro libro por su código o, si no hay, por el
 * municipio y el nombre. Por nombre solo cuenta el que es igual y no se repite:
 * lo demás queda sin cruzar. Devuelve el error si la clave no identifica la
 * fila, para que Hugo corrija las columnas.
 */
export function cruzarLibro(anexo: TablaAnexo, fuente: FuenteCruce, hojas: readonly Hoja[]): CruceHecho | { error: string } {
  const unidad = unidadDe(anexo.columnas);
  if (!fuente.clave.length || fuente.clave.length !== fuente.claveAnexo.length) return { error: "claveAnexo y clave llevan la misma cantidad de columnas, en el mismo orden." };
  const propias = fuente.claveAnexo.map((c) => posicionDe(anexo.columnas, c));
  const falta = fuente.claveAnexo.find((_, i) => propias[i] < 0);
  if (falta) return { error: `El anexo no tiene la columna "${falta}". Tiene ${anexo.columnas.join(", ")}.` };
  const tabla = fuenteDeLibro(hojas, fuente.hoja, [...fuente.clave, fuente.columna]);
  if ("error" in tabla) return { error: `${fuente.documento}: ${tabla.error}` };

  const porCodigo = propias.length === 1 && sonCodigos(anexo.filas.map((f) => f[propias[0]]));
  const { municipio } = columnasSedes(anexo);
  const municipios = new Set(anexo.filas.map((f) => claveEncabezado(f[municipio])));
  if (!porCodigo && municipio >= 0 && municipios.size > 1 && !propias.includes(municipio)) {
    return { error: `Al cruzar por nombre agrega el municipio a la clave: hay ${unidad.varios} que se llaman igual en municipios distintos.` };
  }

  const claves = anexo.filas.map((f) => claveDe(propias.map((i) => f[i]), porCodigo));
  const veces = new Map<string, number>();
  for (const c of claves) if (c) veces.set(c, (veces.get(c) ?? 0) + 1);
  const repetidas = new Set([...veces].flatMap(([c, n]) => (n > 1 ? [c] : [])));
  if (porCodigo && repetidas.size) return { error: `En el anexo "${fuente.claveAnexo[0]}" se repite en varias filas: no identifica cada ${unidad.uno}. Usa el código propio.` };

  const deLibro = fuente.clave.map((c) => posicionDe(tabla.columnas, c));
  const columna = posicionDe(tabla.columnas, fuente.columna);
  const delLibro = new Map<string, string | number | null>();
  const contradicen = new Set<string>();
  for (const f of tabla.filas) {
    const clave = claveDe(deLibro.map((i) => f[i]), porCodigo);
    if (!clave) continue;
    const dato = datoDe(f[columna]);
    if (delLibro.has(clave) && delLibro.get(clave) !== dato) contradicen.add(clave);
    delLibro.set(clave, dato);
  }

  const conFila = claves.filter((c) => c !== null && delLibro.has(c));
  if (!conFila.length) return { error: `Ningún valor de "${fuente.clave.join(", ")}" en ${fuente.documento} coincide con el anexo. Revisa las columnas de la clave.` };
  const dudosas = [...new Set(conFila)].filter((c) => contradicen.has(c!));
  if (porCodigo && dudosas.length) {
    return { error: `En ${fuente.documento} hay ${dudosas.length} códigos repetidos con datos distintos (por ejemplo ${dudosas.slice(0, 3).join(", ")}). Puede ser el código de un grupo, como el de la institución: usa el propio de cada ${unidad.uno}.` };
  }

  const datos = new Map<number, string | number>();
  let dudosos = 0;
  let sinFila = 0;
  claves.forEach((c, i) => {
    if (c === null || !delLibro.has(c)) return void sinFila++;
    if (repetidas.has(c) || contradicen.has(c)) return void dudosos++;
    const dato = delLibro.get(c);
    if (dato !== null && dato !== undefined) datos.set(i, dato);
  });

  const numerico = datos.size > 0 && [...datos.values()].every((v) => typeof v === "number");
  const sumaDe = (filas: readonly number[]) => (numerico ? Math.round(filas.reduce((t, i) => t + Number(datos.get(i) ?? 0), 0) * 100) / 100 : null);
  const grupos = new Map<string, { municipio: string; filas: number[] }>();
  anexo.filas.forEach((f, i) => {
    const nombre = municipio >= 0 ? String(f[municipio] ?? "").trim() : "";
    if (!nombre) return;
    const grupo = grupos.get(claveEncabezado(nombre)) ?? { municipio: nombre, filas: [] };
    grupo.filas.push(i);
    grupos.set(claveEncabezado(nombre), grupo);
  });
  const delAnexo = new Set(claves);

  return {
    datos,
    cruce: {
      fuente,
      por: porCodigo ? "codigo" : "nombre",
      unidad,
      activos: claves.length,
      conDato: datos.size,
      sinFila,
      dudosos,
      ajenas: [...delLibro.keys()].filter((c) => !delAnexo.has(c)).length,
      suma: sumaDe([...datos.keys()]),
      valores: numerico ? [] : contarValores([...datos.values()]).slice(0, MAX_VALORES),
      porMunicipio: [...grupos.values()]
        .sort((a, b) => a.municipio.localeCompare(b.municipio, "es"))
        .map((g) => ({ municipio: g.municipio, activos: g.filas.length, conDato: g.filas.filter((i) => datos.has(i)).length, suma: sumaDe(g.filas) })),
    },
  };
}

function contarValores(valores: readonly (string | number)[]) {
  const cuenta = new Map<string, number>();
  for (const v of valores) cuenta.set(String(v), (cuenta.get(String(v)) ?? 0) + 1);
  return [...cuenta].map(([valor, activos]) => ({ valor, activos })).sort((a, b) => b.activos - a.activos || a.valor.localeCompare(b.valor, "es"));
}

/** Títulos de columnas que traen un código. La matrícula sola es la de estudiantes, no la inmobiliaria. */
const TITULO_CODIGO = /\b(codigo|cod|id|identificador|nit|dane|reps|habilitacion|catastral|matricula inmobiliaria|chip|nui|serial|placa)\b/;
const TITULO_NOMBRE = /\b(nombre|sede|institucion|establecimiento|predio|activo|bien|acueducto|sistema|hospital|puesto|centro|ips|ese|tramo|via|vereda|barrio|vivienda|infraestructura)\b/;

/** Las columnas del anexo que identifican cada fila: su código o, si no tiene, el municipio y el nombre. Null si no hay con qué. */
export function claveDelAnexo(anexo: TablaAnexo): { por: "codigo" | "nombre"; columnas: string[] } | null {
  const { dane, municipio } = columnasSedes(anexo);
  const distintos = (i: number, normal: (v: Valor) => string) => new Set(anexo.filas.map((f) => normal(f[i])).filter(Boolean)).size;
  const total = anexo.filas.length;
  if (!total) return null;
  const candidatas = anexo.columnas.flatMap((c, i) => (i !== municipio && TITULO_CODIGO.test(titulo(c)) ? [i] : []));
  const codigo = [...(dane >= 0 ? [dane] : []), ...candidatas].find((i) => distintos(i, normalCodigo) === total && sonCodigos(anexo.filas.map((f) => f[i])));
  if (codigo !== undefined) return { por: "codigo", columnas: [anexo.columnas[codigo]] };
  const nombres = anexo.columnas
    .flatMap((c, i) => (i !== municipio && !candidatas.includes(i) && TITULO_NOMBRE.test(titulo(c)) ? [{ i, n: distintos(i, normalNombre) }] : []))
    .sort((a, b) => b.n - a.n);
  // Un nombre que se repite en casi todas las filas es el de un grupo, no el del activo.
  if (!nombres.length || nombres[0].n < total / 2) return null;
  return { por: "nombre", columnas: [...(municipio >= 0 ? [anexo.columnas[municipio]] : []), anexo.columnas[nombres[0].i]] };
}

/** Lo que ya identifica la fila y no hace falta cruzar. */
const IDENTIFICA = /^(municipio|departamento|zona|sede|institucion|nombre.*|.*\bdane\b.*|georr?eferenciacion|coordenadas|latitud|longitud|no\.?|n°|#|item)$/;
/** Bajo qué fila se busca el encabezado y cuántos valores se muestran de cada columna. */
const FILAS_ENCABEZADO = 40;
const MUESTRA = 6;

/** Si en una lista cada grupo sale una vez, su código tampoco se repite: gana la columna que se llama como la de la sede. */
const deSede = (t: string) => columnaDane([t]) === 0;

export type HojaCruzable = { hoja: string; por: "codigo" | "nombre"; claveAnexo: string[]; clave: string[]; activos: number; columnas: { columna: string; conDato: number; ejemplos: string[] }[] };

/**
 * Las hojas de un libro que traen los activos del anexo, con las columnas que
 * los identifican y lo que tienen las demás. Con esto Hugo escoge qué unir sin
 * abrir cada libro.
 */
export function hojasCruzables(anexo: TablaAnexo, hojas: readonly Hoja[]): HojaCruzable[] {
  const identidad = claveDelAnexo(anexo);
  if (!identidad) return [];
  const { por, columnas: claveAnexo } = identidad;
  const normal = por === "codigo" ? normalCodigo : normalNombre;
  const propio = posicionDe(anexo.columnas, claveAnexo.at(-1)!);
  const conMunicipio = claveAnexo.length > 1;
  const propios = new Set(anexo.filas.map((f) => normal(f[propio])).filter(Boolean));
  // Un solo nombre igual puede ser casualidad.
  const minimo = por === "codigo" ? 1 : Math.min(3, propios.size);
  return hojas.flatMap((h) => {
    // El encabezado es la fila con títulos más cercana sobre la primera coincidencia: antes puede haber cuadros de resumen.
    const primera = h.filas.slice(0, FILAS_ENCABEZADO + 1).findIndex((f) => f.some((c) => propios.has(normal(c))));
    const e = h.filas.slice(0, Math.max(primera, 0)).findLastIndex((f) => f.filter((c) => typeof c === "string" && c.trim()).length >= 3);
    if (e < 0) return [];
    const encabezados = h.filas[e].map((c) => String(c ?? "").trim());
    const filas = h.filas.slice(e + 1);
    const deMunicipio = encabezados.findIndex((t) => /^municipio\b/.test(titulo(t)));
    if (conMunicipio && deMunicipio < 0) return [];
    const claves = encabezados.flatMap((t, i) => {
      if (!t || i === deMunicipio) return [];
      const hallados = filas.map((f) => normal(f[i])).filter((c) => propios.has(c));
      const unicos = new Set(hallados).size;
      // El código de un grupo se repite en sus filas: no sirve de clave. Un nombre sí se puede repetir en otro municipio.
      return unicos >= minimo && (por === "nombre" || unicos === hallados.length) ? [{ t, i, unicos }] : [];
    });
    const clave = claves.sort((a, b) => b.unicos - a.unicos || Number(deSede(b.t)) - Number(deSede(a.t)))[0];
    if (!clave) return [];
    const suyas = filas.filter((f) => propios.has(normal(f[clave.i])));
    const columnas = encabezados.flatMap((columna, i) => {
      if (!columna || i === clave.i || IDENTIFICA.test(titulo(columna))) return [];
      const datos = suyas.flatMap((f) => datoDe(f[i]) ?? []);
      if (!datos.length) return [];
      return [{ columna, conDato: datos.length, ejemplos: contarValores(datos).slice(0, MUESTRA).map((v) => v.valor.slice(0, 50)) }];
    });
    if (!columnas.length) return [];
    return [{ hoja: h.nombre, por, claveAnexo, clave: [...(conMunicipio ? [encabezados[deMunicipio]] : []), clave.t], activos: clave.unicos, columnas }];
  });
}

const formato = new Intl.NumberFormat("es-CO");

/** Las cifras de los cruces para el texto de un documento: las de su municipio o las del proyecto. */
export function textoCruces(cruces: readonly CruceActivos[], ambito: string): string {
  const lineas = cruces.flatMap((c) => {
    const deAqui = ambito ? c.porMunicipio.find((m) => claveEncabezado(m.municipio) === claveEncabezado(ambito)) : c;
    if (!deAqui) return [];
    const suma = deAqui.suma === null ? "" : `, suman ${formato.format(deAqui.suma)}`;
    return [`- ${c.fuente.titulo} (${c.fuente.documento}): ${deAqui.conDato} de ${deAqui.activos} ${c.unidad.varios} tienen el dato${suma}${c.por === "nombre" ? ". Se cruzó por nombre, así que es una cifra por verificar" : ""}.`];
  });
  if (!lineas.length) return "";
  return `=== CRUCE CON OTROS LIBROS ===\nEl código ya unió estos libros con el anexo${ambito ? `. Cifras de ${ambito}` : ""}:\n${lineas.join("\n")}\nUsa estas cifras y no repitas el cruce. Que una fila no tenga el dato no es un descuadre: hay libros que solo traen una parte. No lo anotes en pendientes.`;
}

export type OtrasFuentes = { ambito: string; unidad: UnidadAnexo; porNombre: boolean; total: number; lista: { nombre: string; detalle: string }[]; porDetalle: { valor: string; activos: number }[] };

/** El nombre y el código con que se reconoce una fila del anexo. */
function nombrador(anexo: TablaAnexo) {
  const clave = claveDelAnexo(anexo);
  const codigo = clave?.por === "codigo" ? posicionDe(anexo.columnas, clave.columnas[0]) : -1;
  const { municipio } = columnasSedes(anexo);
  const nombres = anexo.columnas.flatMap((c, i) => (i !== municipio && i !== codigo && TITULO_NOMBRE.test(titulo(c)) && !TITULO_CODIGO.test(titulo(c)) ? [i] : []));
  const nombre = nombres.find((i) => /^(nombre (de (la )?)?)?sede( educativa)?$/.test(titulo(anexo.columnas[i]))) ?? nombres[0] ?? -1;
  const texto = (f: TablaAnexo["filas"][number], i: number) => (i >= 0 ? String(f[i] ?? "").trim() : "");
  return { codigo: (f: TablaAnexo["filas"][number]) => texto(f, codigo), nombre: (f: TablaAnexo["filas"][number]) => texto(f, nombre) };
}

/** Los activos del documento donde el expediente registra otra intervención o financiación. Null si no se cruzó ese dato. */
export function otrasFuentes(anexo: TablaAnexo, hechos: readonly CruceHecho[], ambito: string): OtrasFuentes | null {
  const financiacion = hechos.filter((h) => h.cruce.fuente.clase === "financiacion");
  const { municipio } = columnasSedes(anexo);
  if (!financiacion.length || (ambito && municipio < 0)) return null;
  const de = nombrador(anexo);
  const suyas = anexo.filas.flatMap((f, i) => (!ambito || claveEncabezado(f[municipio]) === claveEncabezado(ambito) ? [{ f, i }] : []));
  const lista = suyas.flatMap(({ f, i }) => {
    const detalles = [...new Set(financiacion.flatMap((h) => (h.datos.has(i) ? [String(h.datos.get(i))] : [])))];
    if (!detalles.length) return [];
    const [nombre, codigo] = [de.nombre(f), de.codigo(f)];
    return [{ nombre: nombre && codigo ? `${nombre} (${codigo})` : nombre || codigo || `Fila ${i + 1}`, detalle: detalles.join(", ") }];
  });
  return {
    ambito,
    unidad: unidadDe(anexo.columnas),
    porNombre: financiacion.some((h) => h.cruce.por === "nombre"),
    total: suyas.length,
    lista,
    porDetalle: contarValores(lista.map((s) => s.detalle)),
  };
}

/** El numeral donde cada documento dice que el proyecto no tiene otra financiación. */
const NUMERAL_FINANCIACION: Record<string, RegExp> = {
  unico: /concurrencia/,
  sectorial: /duplicidad/,
  alcalde: /financiacion/,
};

/** Los documentos que afirman que no hay otra financiación. */
export const certificaFinanciacion = (tipo: string) => tipo in NUMERAL_FINANCIACION;

/** Más nombres que estos no se leen en un recuadro: se remite al anexo. */
const MAX_NOMBRES = 20;

const cuantos = ({ lista, total, ambito, unidad }: OtrasFuentes) =>
  `${formato.format(lista.length)} de ${unidad.femenino ? "las" : "los"} ${formato.format(total)} ${total === 1 ? unidad.uno : unidad.varios} ${ambito ? `de ${ambito}` : "del proyecto"}`;
const porFuente = ({ porDetalle, unidad }: OtrasFuentes) => porDetalle.map((d) => `${d.valor}, ${d.activos} ${d.activos === 1 ? unidad.uno : unidad.varios}`).join(". ");

/** Una frase donde el modelo cuenta por su cuenta lo que ya agrega el código. */
const YA_LO_DICE = /otras? intervenci|intervenciones (previas|registradas|f[ií]sicas)|expediente registra/i;

/** Quita esas frases de un texto. Si no queda nada, lo deja como estaba. */
const sinRepetirOtrasFuentes = (texto: string) =>
  texto
    .split(/(?<=\.)\s+(?=\p{Lu})/u)
    .filter((f) => !YA_LO_DICE.test(f))
    .join(" ") || texto;

/** Los puntos de Hugo sobre lo mismo: queda el del código, que trae la cifra. */
export const esDeOtrasFuentes = (texto: string) => YA_LO_DICE.test(texto) || /no financiaci[oó]n|duplicidad de financiaci[oó]n/i.test(texto);

/**
 * Agrega al numeral de financiación lo que registra el expediente. La
 * intervención puede ser otra obra y no lo mismo que entrega el proyecto: eso
 * lo confirma la entidad, así que va entre corchetes y el Word lo resalta.
 */
export function ponerOtrasFuentes(numerales: readonly NumeralCertificado[], tipo: string, otras: OtrasFuentes | null): NumeralCertificado[] {
  const patron = NUMERAL_FINANCIACION[tipo];
  if (!patron || !otras?.lista.length) return [...numerales];
  const i = numerales.findIndex((n) => patron.test(claveEncabezado(n.titulo)));
  if (i < 0) return [...numerales];
  const parrafo = `El expediente registra intervenciones físicas o recursos de otras fuentes en ${cuantos(otras)}. [Confirmar antes de firmar que su alcance es distinto al de este proyecto y precisarlo aquí]`;
  return numerales.map((n, k) => (k === i ? { ...n, parrafos: n.parrafos.map(sinRepetirOtrasFuentes), notas: [...n.notas.filter((t) => !YA_LO_DICE.test(t)), parrafo] } : n));
}

const NIEGA_OTRAS = /\b(ni|no) (est[aá]n? siendo|han? sido|han? recibido|reciben?|cuentan? con)\b[^.]*\b(otr[ao]s?|fuentes|recursos)\b/i;

/** Si el numeral niega para los activos lo que el expediente registra. Decir que el proyecto no tiene otras fuentes sí se puede. */
export function niegaOtrasFuentes(numerales: readonly NumeralCertificado[], tipo: string, otras: OtrasFuentes | null): string[] {
  const patron = NUMERAL_FINANCIACION[tipo];
  if (!patron || !otras?.lista.length) return [];
  const { unidad } = otras;
  return numerales
    .filter((n) => patron.test(claveEncabezado(n.titulo)))
    .flatMap((n) => n.parrafos.flatMap((p) => p.split(/(?<=\.)\s+/)))
    .filter((f) => (/sido|siendo/i.test(f) || f.toLowerCase().includes(unidad.varios)) && NIEGA_OTRAS.test(f))
    .slice(0, 1)
    .map((f) => `El numeral de financiación dice "${f.slice(0, 160)}" y el expediente registra otra intervención en ${cuantos(otras)}. Di solo que este proyecto se financia con Obras por Impuestos, sin afirmar que ${losActivos(unidad)} no han recibido otros recursos.`);
}

const PARA_VERIFICAR = "Se cruzó por nombre, sin un código en común";

/** La lista de esos activos, al final de la nota para la entidad. */
export function notaDeOtrasFuentes(otras: OtrasFuentes): string {
  const { unidad } = otras;
  const lista = otras.lista.length > MAX_NOMBRES ? "La lista está en la hoja Cruce del anexo." : `${unidad.varios[0].toUpperCase()}${unidad.varios.slice(1)}: ${otras.lista.map((s) => `${s.nombre}, ${s.detalle}`).join(". ")}.`;
  return `Otras fuentes registradas en el expediente: ${cuantos(otras)}. ${porFuente(otras)}. ${lista}${otras.porNombre ? ` ${PARA_VERIFICAR}: compruebe que sea ${unidad.femenino ? "la misma" : "el mismo"} ${unidad.uno}.` : ""} Verifique con cada fuente que no paga lo mismo que entrega el proyecto.`;
}

/** Ese mismo punto en la lista del equipo. */
export const pendienteDeOtrasFuentes = (otras: OtrasFuentes) =>
  `${cuantos(otras)} ${otras.lista.length === 1 ? "registra" : "registran"} otra intervención o financiación. Confirma que no paga lo mismo que entrega el proyecto.${otras.porNombre ? ` ${PARA_VERIFICAR}.` : ""}`;

/** Lo que Hugo tiene que saber de esos activos al escribir el documento. */
export function textoOtrasFuentes(tipo: string, otras: OtrasFuentes | null): string {
  if (!certificaFinanciacion(tipo) || !otras) return "";
  const donde = otras.ambito || "el proyecto";
  if (!otras.lista.length) return `=== OTRAS FUENTES DE FINANCIACIÓN ===\nEl cruce no encontró ${otras.unidad.varios} de ${donde} con otra intervención registrada. No digas en el documento ni en pendientes que las hay.`;
  return `=== OTRAS FUENTES DE FINANCIACIÓN ===\nEl expediente registra otra intervención en ${cuantos(otras)}. ${porFuente(otras)}. El código agrega esa cifra al numeral de financiación, con lo que la entidad debe confirmar, y la lista a la nota. No la repitas ni la pongas en pendientes. Escribe el numeral sobre lo que financia el proyecto, sin afirmar que ${losActivos(otras.unidad)} no reciben otros recursos.`;
}

/** La hoja del anexo con lo que dice cada libro de cada activo. */
export function hojaCruce(anexo: TablaAnexo, hechos: readonly CruceHecho[]): (string | number | Date | null)[][] {
  const { municipio } = columnasSedes(anexo);
  const de = nombrador(anexo);
  const { uno } = unidadDe(anexo.columnas);
  return [
    [`Lo que otros libros dicen de cada ${uno}. Una celda vacía dice que ese libro no trae el dato o que no se pudo cruzar.`],
    ["Código", "Municipio", `${uno[0].toUpperCase()}${uno.slice(1)}`, ...hechos.map((h) => h.cruce.fuente.titulo)],
    ["", "", "Libro de origen", ...hechos.map((h) => h.cruce.fuente.documento)],
    ["", "", "Cómo se cruzó", ...hechos.map((h) => (h.cruce.por === "codigo" ? "Por código" : "Por nombre, verificar"))],
    ...anexo.filas.map((f, i) => [de.codigo(f) || null, municipio >= 0 ? f[municipio] : null, de.nombre(f) || null, ...hechos.map((h) => h.datos.get(i) ?? null)]),
  ];
}
