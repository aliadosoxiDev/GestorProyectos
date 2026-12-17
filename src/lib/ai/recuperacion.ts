import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";

export type TextoConsultable = { documento: string; titulo: string; version: string | null; texto: string };
export type Tramo = Omit<TextoConsultable, "texto"> & { pagina: number | null; desde: number; fragmento: string; huella: string };

const grupos = [
  "escuela colegio escolar educativo educativa educacion aula estudiante alumnado alumno",
  "hospital hospitalario hospitalaria clinica salud sanitario sanitaria",
  "desercion abandono permanencia retencion",
  "matricula matriculado escolarizacion",
  "pupitre mobiliario silla escritorio mesa mueble amoblamiento",
  "computador computadora portatil informatica tic tableta computo ordenador",
  "dotacion suministro adquisicion compra equipamiento",
  "interventoria supervision fiscalizacion",
  "reparacion rehabilitacion adecuacion mejoramiento mantenimiento restauracion",
  "carretera via vial pavimento pavimentacion camino",
  "acueducto agua potable potabilizacion",
  "saneamiento alcantarillado residual vertimiento",
  "constancia certificacion certificado acreditar acreditacion",
  "predio inmueble terreno lote titularidad propiedad",
  "tributario impuesto renta tributaria",
  "emergencia calamidad desastre damnificado afectacion",
  "presupuesto costo precio valor cotizacion",
  "beneficiario poblacion habitante",
  "cronograma plazo duracion tiempo",
  "poliza garantia aseguramiento",
  "fiducia fiduciario fiduciaria fideicomiso",
];
const vacias = new Set("las los del que por para desde con sin una unos unas sobre como cual cuales debe son mas entre cuanto donde necesita puede tienen".split(" "));
const normal = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const concepto = new Map(grupos.flatMap((g, i) => g.split(" ").map((t) => [t, i] as const)));
/** Términos con repetición, para contar frecuencias. */
function terminos(s: string) {
  return (normal(s).match(/[a-z0-9]{3,}/g) ?? []).filter((t) => !vacias.has(t)).map((t) =>
    concepto.has(t) ? t : t.length > 4 && t.endsWith("es") && concepto.has(t.slice(0, -2)) ? t.slice(0, -2) : t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t);
}
const tokens = (s: string) => [...new Set(terminos(s))];

/** En SECOP un sector compartido no basta para comparar dos objetos de compra. */
const objetos = new Set(["mobiliario", "computador", "carretera", "acueducto", "saneamiento", "interventoria", "poliza"].map((t) => concepto.get(t)!));
export function objetoCompatible(necesidad: string, descripcion: string) {
  const temas = tokens(necesidad).map((t) => concepto.get(t));
  const requeridos = temas.filter((c) => c !== undefined && objetos.has(c));
  const presentes = new Set(tokens(descripcion).map((t) => concepto.get(t)));
  const sectores = [concepto.get("escuela"), concepto.get("hospital")].filter((c) => temas.includes(c));
  if (sectores.length && !sectores.some((c) => presentes.has(c))) return false;
  if (/^\s*interventor[ií]a/i.test(descripcion) && !temas.includes(concepto.get("interventoria"))) return false;
  return !requeridos.length || requeridos.some((c) => presentes.has(c));
}

export const huellaTexto = (texto: string) => createHash("sha256").update(texto).digest("hex").slice(0, 16);

/** Ventanas con solapamiento sin cruzar páginas. Los desplazamientos son del texto original. */
export function* fragmentar({ texto, ...datos }: TextoConsultable): Generator<Tramo> {
  const huella = huellaTexto(texto);
  let inicio = 0;
  let pagina: number | null = null;
  function* hasta(fin: number) {
    for (let desde = inicio; desde < fin; desde += 1000) {
      const fragmento = texto.slice(desde, Math.min(fin, desde + 1200));
      if (fragmento.trim()) yield { ...datos, huella, pagina, desde, fragmento };
      if (desde + 1200 >= fin) break;
    }
  }
  for (const marca of texto.matchAll(/^\[Página (\d+)\][ \t]*\r?\n?/gm)) {
    yield* hasta(marca.index);
    pagina = Number(marca[1]);
    inicio = marca.index + marca[0].length;
  }
  yield* hasta(texto.length);
}

/**
 * Versión del fragmentado y de los términos que se guardan en
 * `fragmentos_documento`. Si cambian `fragmentar`, `terminos` o los grupos de
 * conceptos, se sube y el relleno vuelve a indexar.
 */
export const VERSION_INDICE = 1;

/** Un fragmento listo para guardar: sus términos en orden (para el `tsvector`), sus grupos de conceptos y su largo en términos. */
export type FragmentoIndice = {
  orden: number;
  desde: number;
  pagina: number | null;
  texto: string;
  terminos: string;
  temas: number[];
  largo: number;
};

/**
 * Desde qué largo una pestaña de hoja de cálculo se indexa solo por su primer
 * fragmento, el que trae su nombre y su encabezado. Son catálogos y modelos de
 * precios de miles de filas: en Risaralda, 9 libros eran el 88 % del índice y
 * sus filas solo meten ruido en BM25. Se consultan por filas con las
 * herramientas de tablas. El mismo tope que `MAX_LIBRO_COMPLETO` en la evaluación.
 */
export const MAX_HOJA_INDEXADA = 300_000;

/** Dónde empieza y termina cada pestaña de más de `MAX_HOJA_INDEXADA` (`## Hoja: ` del extractor de Excel). */
function hojasGrandes(texto: string): [number, number][] {
  const inicios = [...texto.matchAll(/^## Hoja: /gm)].map((m) => m.index);
  return inicios
    .map((inicio, i): [number, number] => [inicio, inicios[i + 1] ?? texto.length])
    .filter(([inicio, fin]) => fin - inicio > MAX_HOJA_INDEXADA);
}

/**
 * Los fragmentos de un texto con lo que BM25 necesita de cada uno, calculado
 * igual que `indexarTramos`: así la búsqueda en Postgres puntúa lo mismo que
 * la búsqueda en memoria. De una pestaña enorme queda solo el comienzo.
 */
export function fragmentosParaIndice(texto: string): FragmentoIndice[] {
  const fragmentos: FragmentoIndice[] = [];
  const grandes = hojasGrandes(texto);
  for (const tramo of fragmentar({ documento: "", titulo: "", version: null, texto })) {
    // Las ventanas avanzan de a 1.000: la primera que empieza en la pestaña trae su nombre y
    // encabezado, y la que cruza su final trae el comienzo de la siguiente.
    if (grandes.some(([inicio, fin]) => tramo.desde >= inicio + 1000 && tramo.desde + tramo.fragmento.length < fin)) continue;
    const lista = terminos(tramo.fragmento);
    const temas = new Set<number>();
    for (const t of lista) {
      const c = concepto.get(t);
      if (c !== undefined) temas.add(c);
    }
    fragmentos.push({
      orden: fragmentos.length,
      desde: tramo.desde,
      pagina: tramo.pagina,
      texto: tramo.fragmento,
      terminos: lista.join(" "),
      temas: [...temas].sort((a, b) => a - b),
      largo: lista.length,
    });
  }
  return fragmentos;
}

type Vectorizar = (entradas: string[]) => Promise<number[][]>;

function coseno(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length) throw new Error("Dimensiones incompatibles");
  let producto = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    producto += a[i] * b[i];
    aa += a[i] ** 2;
    bb += b[i] ** 2;
  }
  const resultado = producto / Math.sqrt(aa * bb);
  if (!Number.isFinite(resultado)) throw new Error("Vector inválido");
  return resultado;
}

/** Una petición acotada por consulta. Sin servicio configurado, el texto permanece en la aplicación. */
async function proveedor(): Promise<Vectorizar | null> {
  const { env } = await import("@/env");
  const { EMBEDDINGS_URL: url, EMBEDDINGS_MODELO: model, EMBEDDINGS_API_KEY: llave } = env;
  if (!url || !model) return null;
  return async (input) => {
    const res = await fetch(url, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", ...(llave && { Authorization: "Bearer " + llave }) },
      body: JSON.stringify({ model, input }),
    });
    if (!res.ok) throw new Error("No se pudo vectorizar la consulta");
    const { data } = z.object({
      data: z.array(z.object({ index: z.number().int(), embedding: z.array(z.number()).min(1).max(8192) })).length(input.length),
    }).parse(await res.json());
    return data.sort((a, b) => a.index - b.index).map((d, i) => {
      if (d.index !== i) throw new Error("Falta un vector");
      return d.embedding;
    });
  };
}

/**
 * Palabras de la consulta que no aparecen en ningún resultado, ni literales ni
 * por su grupo de conceptos. La búsqueda siempre devuelve algo: si de
 * "acueducto veredal Sibundoy" solo "acueducto" tuvo coincidencias, los
 * resultados no responden la pregunta completa y hay que decirlo. Una palabra
 * presente en un solo resultado no se reporta, porque ahí el problema es de
 * orden. Sin resultados devuelve vacío. Adaptado de
 * `licitarus:lib/secop/terminos-cobertura.ts`.
 */
export function terminosSinCobertura(consulta: string, textos: string[], ignorar: string[] = []) {
  if (!textos.length) return [];
  const presentes = new Set(textos.flatMap(terminos));
  const temas = new Set([...presentes].map((t) => concepto.get(t)));
  const omitidos = new Set(ignorar.flatMap(terminos));
  const vistos = new Set<string>();
  const huerfanas: string[] = [];
  for (const palabra of consulta.split(/\s+/)) {
    const [t] = terminos(palabra);
    // Números sueltos son años o importes, no un tema.
    if (!t || /^\d+$/.test(t) || omitidos.has(t) || vistos.has(t)) continue;
    vistos.add(t);
    const cubierta = presentes.has(t) || (concepto.has(t) && temas.has(concepto.get(t)));
    if (!cubierta) huerfanas.push(palabra.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ""));
    if (huerfanas.length >= 3) break;
  }
  return huerfanas;
}

/** Parámetros usuales de BM25: saturación de la frecuencia y peso de la longitud del fragmento. */
const K1 = 1.2;
const B = 0.75;
/** Un término del mismo grupo de conceptos vale menos que la palabra pedida. */
const PESO_CONCEPTO = 0.45;
/** Dos palabras de la consulta que aparecen seguidas, como "fuerza mayor" o "alumbrado público". */
const PESO_PAR = 0.5;

/** Pares de términos contiguos de la consulta, sin repetir. */
function palabrasEnOrden(consulta: string) {
  const lista = terminos(consulta);
  return [...new Set(lista.slice(1).map((t, i) => lista[i] + " " + t))];
}

/** Construye las frecuencias una vez para consultar el mismo corpus por varios requisitos. */
export function indexarTramos(fragmentos: Iterable<Tramo>) {
  const tramos: { tramo: Tramo; contenido: string; frecuencias: Map<string, number>; temas: Map<number, number>; contiguos: Set<string>; largo: number }[] = [];
  const vistos = new Set<string>();
  for (const tramo of fragmentos) {
    const contenido = normal(tramo.fragmento);
    const clave = huellaTexto(contenido.replace(/\s+/g, " ").trim());
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    const lista = terminos(contenido);
    const frecuencias = new Map<string, number>();
    const temas = new Map<number, number>();
    for (const t of lista) {
      frecuencias.set(t, (frecuencias.get(t) ?? 0) + 1);
      const c = concepto.get(t);
      if (c !== undefined) temas.set(c, (temas.get(c) ?? 0) + 1);
    }
    const contiguos = new Set(lista.slice(1).map((t, i) => lista[i] + " " + t));
    tramos.push({ tramo, contenido, frecuencias, temas, contiguos, largo: lista.length });
  }
  return tramos;
}

function* tramosDe(textos: TextoConsultable[]) {
  for (const texto of textos) yield* fragmentar(texto);
}

type Indice = ReturnType<typeof indexarTramos>;

function candidatos(tramos: Indice, consulta: string) {
  const palabras = tokens(consulta);
  const frase = normal(consulta.trim());
  const pares = palabrasEnOrden(consulta);
  const n = tramos.length;
  const promedio = tramos.reduce((s, t) => s + t.largo, 0) / Math.max(1, n);
  const idf = (df: number) => Math.log(1 + (n - df + 0.5) / (df + 0.5));
  const pesos = palabras.map((p) => {
    const c = concepto.get(p);
    return {
      p, c,
      idfTermino: idf(tramos.filter((t) => t.frecuencias.has(p)).length),
      idfConcepto: c === undefined ? 0 : idf(tramos.filter((t) => t.temas.has(c)).length),
    };
  });
  const idfPares = new Map(pares.map((par) => [par, idf(tramos.filter((t) => t.contiguos.has(par)).length)]));
  const idfPar = (par: string) => idfPares.get(par) ?? 0;
  const saturar = (tf: number, largo: number) => (tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * largo) / Math.max(1, promedio)));
  const puntuados = tramos.map((t) => {
    let bm25 = 0;
    for (const { p, c, idfTermino, idfConcepto } of pesos) {
      const tf = t.frecuencias.get(p) ?? 0;
      if (tf) bm25 += idfTermino * saturar(tf, t.largo);
      else if (c !== undefined && t.temas.has(c)) bm25 += PESO_CONCEPTO * idfConcepto * saturar(t.temas.get(c)!, t.largo);
    }
    for (const par of pares) if (t.contiguos.has(par)) bm25 += PESO_PAR * idfPar(par);
    return { tramo: t.tramo, exacto: Boolean(frase) && t.contenido.includes(frase), bm25 };
  });
  const tope = puntuados.reduce((max, c) => Math.max(max, c.bm25), 0) || 1;
  return puntuados
    .map((c) => ({ tramo: c.tramo, exacto: c.exacto, puntos: (c.exacto ? 1 : 0) + c.bm25 / tope }))
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, 24);
}

export function recuperarLocal(indice: Indice, consulta: string, max: number) {
  return seleccionar(candidatos(indice, consulta), max);
}

/**
 * Recuperación local con BM25 sobre términos y grupos de conceptos: una palabra
 * que aparece en pocos fragmentos pesa más que una que aparece en todos. La
 * frase literal completa va primero. El servicio opcional reordena hasta 24 candidatos.
 */
export async function recuperar(
  textos: TextoConsultable[], consulta: string, max = 8, vectorizar?: Vectorizar | null,
) {
  return recuperarEn(indexarTramos(tramosDe(textos)), consulta, max, vectorizar);
}

/**
 * Búsqueda sobre un corpus fijo que arma el índice en la primera consulta y lo
 * reutiliza en las siguientes. Con cientos de archivos, indexar es lo caro: un
 * turno de Hugo con varias búsquedas no vuelve a fragmentar todo el expediente.
 */
export function buscadorDe(textos: TextoConsultable[]) {
  let indice: Indice | null = null;
  return (consulta: string, max = 8, vectorizar?: Vectorizar | null) =>
    recuperarEn((indice ??= indexarTramos(tramosDe(textos))), consulta, max, vectorizar);
}

async function recuperarEn(indice: Indice, consulta: string, max: number, vectorizar?: Vectorizar | null) {
  const palabras = tokens(consulta);
  const mejores = candidatos(indice, consulta);
  let motor = "local";
  if (mejores.length && palabras.length) {
    const generar = vectorizar === undefined ? await proveedor() : vectorizar;
    if (generar) {
      try {
        const [q, ...vectores] = await generar([consulta, ...mejores.map((c) => c.tramo.fragmento)]);
        const similitudes = mejores.map((_, i) => coseno(q, vectores[i]));
        mejores.forEach((c, i) => {
          if (similitudes[i] >= 0.4) c.puntos += similitudes[i];
        });
        mejores.sort((a, b) => Number(b.exacto) - Number(a.exacto) || b.puntos - a.puntos);
        motor = "híbrido";
      } catch {
        motor = "local por fallo de embeddings";
      }
    }
  }
  const resultados = seleccionar(mejores, max);
  return { motor, resultados, sinCobertura: terminosSinCobertura(consulta, resultados.map((r) => r.fragmento)) };
}

function seleccionar(mejores: ReturnType<typeof candidatos>, max: number) {
  const resultados: Tramo[] = [];
  for (const { tramo, puntos } of mejores) {
    if (puntos <= 0) continue;
    if (resultados.some((r) => r.documento === tramo.documento && r.pagina === tramo.pagina && Math.abs(r.desde - tramo.desde) <= 1000)) continue;
    resultados.push(tramo);
    if (resultados.length >= max) break;
  }
  return resultados;
}
