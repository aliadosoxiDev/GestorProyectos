import { CITAS_PEGADAS, escribirCita, partesDeCita } from "@/lib/citas-fuente";
import type { CalculoIdea, ObservacionIdea, PerfilIdea } from "@/db/schema";
import { totalesDeTabla } from "@/features/expediente/domain/calculo-tablas";
import { todasEnCeldas } from "@/features/expediente/domain/tablas";
import { digitos, lecturas, lecturasDeDocumento } from "./lectura-numeros";

/** Una fuente de la cita: su posición desde 1, como en [n], y el documento del expediente. */
export type FuenteCitada = { fuente: number; documento: string };

/** Una cifra del perfil citada a uno o varios documentos del expediente. */
export type CifraCitada = {
  /** Ruta del campo del perfil, como `poblacion.descripcion` o `causas.0`. */
  campo: string;
  /** La cifra como la escribió el perfil. */
  cifra: string;
  /**
   * Los documentos de la cita. Una cita [1, 4] respalda la cifra si aparece en
   * cualquiera de los dos: cada uno aporta parte de la frase.
   */
  fuentes: FuenteCitada[];
  /** La cláusula del perfil que respalda la cita, para elegir dónde aparece la cifra en el documento. */
  frase: string;
  /** Por cuánto se multiplica si va en millones o en miles de millones. Sin unidad no está. */
  multiplicador?: number;
};

/** Lo que encontró el cotejo de una cifra en el texto de sus documentos. */
export type CifraCotejada = CifraCitada & {
  /** null si ninguno de los documentos tiene texto extraído: no se pudo cotejar. */
  encontrada: boolean | null;
  /** El documento donde apareció. */
  en: FuenteCitada | null;
  /** Unas líneas alrededor de la aparición, para que el validador vea qué dice el documento. */
  contexto: string | null;
  /** Salió de una cuenta con estos números, que no están en ninguno de los documentos citados. */
  sinOrigen?: string[];
};

/** Campos sin citas por regla del perfil. */
const SIN_CITAS = new Set(["nombre", "localizacion", "fuentes"]);
/** Los números de fuente de una cita, sin repetir. */
const fuentesDeCita = (cita: string) => [...new Set(partesDeCita(cita).map((p) => p.fuente))];
/**
 * Un número con sus separadores: «58.000», «3,5», «45 123». El espacio solo
 * une grupos de tres cifras, para no juntar «2026 15».
 */
const NUMERO = /\d+(?:[.,']\d+|\s\d{3}(?!\d))*/g;
const MILES_DE_MILLONES = /^\s*mil\s+millones/i;
/** La unidad de una cifra. En «2.007 a 2.810 millones» la del final vale para las dos. */
const EN_MILLONES = /^\s*(?:(?:a|y|-|–)\s*\$?\s*\d[\d.,]*\s*)?((?:mil\s+)?mill(?:ones|ón))(?!\p{L})/iu;

function multiplicadorDe(despues: string): number | undefined {
  const unidad = EN_MILLONES.exec(despues)?.[1];
  if (!unidad) return undefined;
  return MILES_DE_MILLONES.test(unidad) ? 1e9 : 1e6;
}
/** Ventana de contexto a cada lado de la cifra encontrada. */
const CONTEXTO = 160;
/** Cifras que se cotejan por idea: el resto no cambia el dictamen. */
export const MAX_CIFRAS = 40;

/** Los textos del perfil con su ruta, sin los campos que no llevan citas. */
function textosDelPerfil(valor: unknown, ruta: string[] = []): { campo: string; texto: string }[] {
  if (typeof valor === "string") return [{ campo: ruta.join("."), texto: valor }];
  if (Array.isArray(valor)) return valor.flatMap((v, i) => textosDelPerfil(v, [...ruta, String(i)]));
  if (valor && typeof valor === "object") {
    return Object.entries(valor).flatMap(([k, v]) => (ruta.length === 0 && SIN_CITAS.has(k) ? [] : textosDelPerfil(v, [...ruta, k])));
  }
  return [];
}

/** Los valores de todos los números que escribe el perfil, con o sin cita. */
export const cifrasEscritas = (perfil: PerfilIdea): ReadonlySet<string> =>
  new Set(textosDelPerfil(perfil).flatMap(({ texto }) => [...texto.replace(CITAS_PEGADAS, " ").matchAll(NUMERO)].flatMap((m) => lecturas(m[0]))));

/**
 * Las cifras del perfil que se citan a un documento del expediente. Cada cita
 * respalda las cifras escritas entre la cita anterior (o el inicio de la
 * frase) y ella. Los números de un dígito no se cotejan: son conteos del
 * propio texto ("2 causas") o aparecen en cualquier documento.
 */
export function cifrasCitadas(perfil: PerfilIdea): CifraCitada[] {
  const documentos = perfil.fuentes.map((f) => (!f.url && f.documento?.trim() ? f.documento.trim() : null));
  const citadas: CifraCitada[] = [];
  const vistas = new Set<string>();
  for (const { campo, texto } of textosDelPerfil(perfil)) {
    let desde = 0;
    for (const cita of texto.matchAll(CITAS_PEGADAS)) {
      const tramo = texto.slice(desde, cita.index);
      const inicioFrase = Math.max(tramo.lastIndexOf(". "), tramo.lastIndexOf("\n"));
      const clausula = inicioFrase >= 0 ? tramo.slice(inicioFrase + 1) : tramo;
      desde = cita.index + cita[0].length;
      const fuentes = fuentesDeCita(cita[0]).flatMap((fuente) => {
        const documento = documentos[fuente - 1];
        return documento ? [{ fuente, documento }] : [];
      });
      if (!fuentes.length) continue;
      const cifras = [...clausula.matchAll(NUMERO)].filter((m) => digitos(m[0]).length > 1);
      for (const m of cifras) {
        const cifra = m[0];
        const multiplicador = multiplicadorDe(clausula.slice(m.index + cifra.length));
        const clave = `${fuentes.map((f) => f.documento).sort().join("\u0001")}\u0000${digitos(cifra)}\u0000${multiplicador ?? ""}`;
        if (vistas.has(clave)) continue;
        vistas.add(clave);
        citadas.push({ campo, cifra: cifra.trim(), fuentes, frase: clausula.trim(), ...(multiplicador ? { multiplicador } : {}) });
      }
    }
  }
  // Las cifras largas primero: un "39" aparece en cualquier tabla, un "10.627" no.
  return citadas
    .map((c, i) => ({ c, i }))
    .sort((a, b) => digitos(b.c.cifra).length - digitos(a.c.cifra).length || a.i - b.i)
    .slice(0, MAX_CIFRAS)
    .map(({ c }) => c);
}

/**
 * Las cifras de un texto sin citas [n], como la prosa del documento técnico,
 * para cotejarlas contra los documentos que se digan. Cada una va con su frase
 * y con lo que le sigue, que la distingue de otra igual («12 sedes» y «12 meses»).
 */
export function cifrasDeProsa(campo: string, texto: string, documentos: readonly string[]): (CifraCitada & { sigue: string })[] {
  const fuentes = documentos.map((documento, i) => ({ fuente: i + 1, documento }));
  return texto.split(/(?<=[.!?])\s+|\n+/).flatMap((frase) =>
    [...frase.matchAll(NUMERO)].filter((m) => digitos(m[0]).length > 1).map((m) => {
      const despues = frase.slice(m.index + m[0].length);
      const multiplicador = multiplicadorDe(despues);
      const sigue = /^[\s%$]*\p{L}*/u.exec(despues)![0].trim().toLowerCase();
      return { campo, cifra: m[0].trim(), fuentes, frase: frase.trim(), sigue, ...(multiplicador ? { multiplicador } : {}) };
    }),
  );
}

/** Apariciones que se miran por cifra para elegir la del contexto más parecido. */
const MAX_APARICIONES = 200;

/** Lo que puede ir pegado antes de una cantidad: la moneda o una palabra que la extracción juntó. */
const PEGADO_ANTES = /^(?:COP|USD|\p{L}{4,})$/iu;
/** Lo que puede ir pegado después: una unidad, como en «200Mbps» o «45m2». */
const PEGADO_DESPUES = /^\p{L}{1,5}[23]?$/u;

/**
 * Los números de un documento que pueden ser una cantidad. Los que van dentro
 * de un código no: el 124 de la carpeta S124, el 655 del archivo D0655 y el
 * 992 de una huella 3cb992b95a respaldaban las 124 sedes, los 655 equipos y
 * las 992 terminales de una idea.
 */
function* numerosDeDocumento(texto: string) {
  for (const m of texto.matchAll(NUMERO)) {
    const fin = m.index + m[0].length;
    const antes = /[\p{L}\p{N}_]*$/u.exec(texto.slice(Math.max(0, m.index - 40), m.index))![0];
    const despues = /^[\p{L}\p{N}_]*/u.exec(texto.slice(fin, fin + 40))![0];
    if ((!antes || PEGADO_ANTES.test(antes)) && (!despues || PEGADO_DESPUES.test(despues))) yield m;
  }
}

/** Dónde aparece cada cifra en un texto, por su valor. */
function indiceDeCifras(texto: string) {
  const indice = new Map<string, number[]>();
  for (const m of numerosDeDocumento(texto)) {
    for (const clave of lecturasDeDocumento(m[0])) {
      const lista = indice.get(clave) ?? [];
      if (lista.length < MAX_APARICIONES) lista.push(m.index);
      indice.set(clave, lista);
    }
  }
  return indice;
}

/**
 * Los totales que salen de las tablas de un texto, por su valor. Una
 * hoja con 139 sedes y 700 equipos respalda esas dos cifras aunque ninguna
 * esté escrita en ella.
 */
function totalesDelTexto(texto: string): Map<string, string> {
  const totales = new Map<string, string>();
  for (const t of todasEnCeldas(texto).flatMap(totalesDeTabla)) {
    const clave = String(t.valor);
    if (digitos(clave).length > 1 && !totales.has(clave)) totales.set(clave, t.descripcion);
  }
  return totales;
}

const palabras = (texto: string) =>
  new Set((texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().match(/[a-z]{4,}/g) ?? []));

/** La ventana alrededor de una posición, en una línea. */
const ventana = (texto: string, posicion: number) =>
  texto.slice(Math.max(0, posicion - CONTEXTO), posicion + CONTEXTO).replace(/\s+/g, " ").trim();

/**
 * Busca cada cifra citada en el texto extraído de su documento. Compara el
 * valor, no el texto: un redondeo o una conversión (de pesos a millones) cuenta
 * como no encontrada. De las apariciones elige la que
 * comparte más palabras con la frase del perfil: en una tabla grande un número
 * corto aparece por azar. Si no está escrita, vale que sea un total de sus
 * tablas (filas o suma de una columna). `textoDe` devuelve null si el documento no tiene
 * texto o no está en el expediente.
 */
export function cotejarCifras(
  citadas: readonly CifraCitada[],
  textoDe: (documento: string) => string | null,
  calculos: readonly CalculoIdea[] = [],
): CifraCotejada[] {
  const cuentaDe = buscadorDeCuentas(calculos);
  const leidos = new Map<string, { texto: string; indice: ReturnType<typeof indiceDeCifras>; totales?: Map<string, string> } | null>();
  const leer = (documento: string) => {
    if (!leidos.has(documento)) {
      const texto = textoDe(documento);
      leidos.set(documento, texto ? { texto, indice: indiceDeCifras(texto) } : null);
    }
    return leidos.get(documento) ?? null;
  };
  const documentos = [...new Set(citadas.flatMap((c) => c.fuentes.map((f) => f.documento)))];
  const totalesDe = (leido: NonNullable<ReturnType<typeof leer>>) => (leido.totales ??= totalesDelTexto(leido.texto));
  /** Si un número de una cuenta está en un documento citado o lo dio otra herramienta al leer el expediente. */
  const tieneOrigen = (numero: string) => {
    const valores = lecturas(numero);
    return (
      calculos.some((c) => c.herramienta !== "calcular" && c.cifras.some((x) => Number(x) === Number(numero))) ||
      documentos.some((d) => {
        const leido = leer(d);
        return leido !== null && valores.some((v) => leido.indice.has(v) || totalesDe(leido).has(v));
      })
    );
  };
  return citadas.map((c) => {
    const buscadas = palabras(c.frase);
    let conTexto = false;
    let mejor: { en: FuenteCitada; contexto: string; comunes: number } | null = null;
    for (const f of c.fuentes) {
      const leido = leer(f.documento);
      if (!leido) continue;
      conTexto = true;
      for (const posicion of lecturas(c.cifra).flatMap((l) => leido.indice.get(l) ?? [])) {
        const contexto = ventana(leido.texto, posicion);
        const comunes = [...palabras(contexto)].filter((p) => buscadas.has(p)).length;
        if (!mejor || comunes > mejor.comunes) mejor = { en: f, contexto, comunes };
      }
    }
    if (mejor) return { ...c, encontrada: true, en: mejor.en, contexto: mejor.contexto };
    for (const f of c.fuentes) {
      const leido = leer(f.documento);
      if (!leido) continue;
      const total = lecturas(c.cifra).map((l) => totalesDe(leido).get(l)).find(Boolean);
      if (total) return { ...c, encontrada: true, en: f, contexto: `No está escrita, sale de calcular la tabla: ${total}.` };
    }
    const calculo = cuentaDe(c.cifra, c.multiplicador);
    if (conTexto && calculo) {
      const sinOrigen = operandosDeCifra(calculo, c).filter((n) => !esFactor(n) && !tieneOrigen(n));
      if (sinOrigen.length) return { ...c, encontrada: false, en: null, contexto: null, sinOrigen };
      const sobre = calculo.documentos.length ? ` sobre ${calculo.documentos.join(", ")}` : "";
      return { ...c, encontrada: true, en: c.fuentes[0], contexto: `No está escrita: la calculó ${calculo.herramienta}${sobre}. Operación: ${calculo.operacion}` };
    }
    return { ...c, encontrada: conTexto ? false : null, en: null, contexto: null };
  });
}

/** El cotejo como lo lee el validador. Null si no hay cifras citadas a documentos. */
export function textoCotejo(cotejadas: readonly CifraCotejada[]): string | null {
  if (!cotejadas.length) return null;
  const lineas = cotejadas.map((c) => {
    const citas = c.fuentes.map((f) => `[${f.fuente}] ${f.documento}`).join(" y ");
    const base = `- Cifra "${c.cifra}" en ${c.campo}, citada a ${citas}:`;
    const varios = c.fuentes.length > 1;
    if (c.encontrada === null) return `${base} ${varios ? "ninguno tiene" : "el documento no tiene"} texto extraído, no se pudo cotejar.`;
    if (c.sinOrigen) return `${base} NO está escrita. Sale de una cuenta con números que no aparecen en los documentos citados: ${c.sinOrigen.join(", ")}.`;
    if (!c.encontrada) return `${base} NO aparece en el texto extraído ${varios ? "de ninguno" : "del documento"}.`;
    return `${base} aparece${varios ? ` en [${c.en!.fuente}]` : ""}. Contexto: "${c.contexto}"`;
  });
  return `=== COTEJO AUTOMÁTICO DE CIFRAS CON LOS DOCUMENTOS ===\n${lineas.join("\n")}`;
}

/**
 * Una sola observación con las cifras que su documento no trae ni salen de una
 * cuenta guardada. La pone el código: el cotejo avisó que tres totales de una
 * donación no aparecían y el validador los dio por respaldados. Las que no se
 * pudieron cotejar no entran, porque de ellas no se sabe nada.
 */
export function observacionSinRespaldo(cotejadas: readonly CifraCotejada[]): ObservacionIdea[] {
  return [...observacionCuentaSinOrigen(cotejadas), ...observacionNoEscritas(cotejadas.filter((c) => c.encontrada === false && !c.sinOrigen))];
}

/** Las cifras que salen de una cuenta bien hecha con números que nadie sabe de dónde vienen. */
function observacionCuentaSinOrigen(cotejadas: readonly CifraCotejada[]): ObservacionIdea[] {
  const lista = cotejadas.flatMap((c) => (c.sinOrigen ? [`${c.cifra} (usa ${c.sinOrigen.join(", ")})`] : []));
  if (!lista.length) return [];
  return [
    {
      aspecto: "evidencia",
      severidad: "media",
      detalle: `Estas cifras salen de una cuenta con números que no aparecen en los documentos citados: ${lista.join(", y ")}.`,
      sugerencia: "Saca esos números contando, sumando o cruzando las tablas del expediente, para que quede de dónde vienen, o cita el documento que los trae.",
      origen: "codigo",
    },
  ];
}

function observacionNoEscritas(sueltas: readonly CifraCotejada[]): ObservacionIdea[] {
  if (!sueltas.length) return [];
  const porCita = Map.groupBy(sueltas, (c) => c.fuentes.map((f) => `[${f.fuente}] ${f.documento}`).join(" y "));
  const lista = [...porCita].map(([cita, cs]) => `${cs.map((c) => c.cifra).join(", ")} en ${cita}`).join(", y ");
  return [
    {
      aspecto: "evidencia",
      severidad: "media",
      detalle: `Estas cifras no están escritas en el documento que se cita ni salen de una cuenta guardada con la idea: ${lista}.`,
      sugerencia: "Cita el documento que trae cada cifra. Si es una suma o una conversión, pídele a Hugo que la recalcule con el documento, para que quede la cuenta.",
      origen: "codigo",
    },
  ];
}

/** Un número de dos dígitos sale por azar en una cuenta que devuelve muchos: ahí no prueba nada. */
const MIN_DIGITOS_CUENTA = 3;
const POCAS_CIFRAS = 5;

/** Un redondeo coincide con más facilidad que el número exacto, así que pide un dígito más. */
const MIN_DIGITOS_REDONDEO = 4;

/** Si una cuenta dio una cifra que, escrita en millones con esos decimales, es esta. */
function esRedondeoDe(calculo: CalculoIdea, cifra: string, multiplicador: number): boolean {
  if (digitos(cifra).length < (calculo.cifras.length <= POCAS_CIFRAS ? MIN_DIGITOS_CUENTA : MIN_DIGITOS_REDONDEO)) return false;
  return lecturas(cifra).some((l) => {
    const paso = multiplicador / 10 ** (l.split(".")[1]?.length ?? 0);
    return calculo.cifras.some((c) => Math.abs(Number(c) - Number(l) * multiplicador) <= paso / 2);
  });
}

/** Los números que se escribieron para llegar a una cifra. Vacío si la cuenta no los guardó. */
function operandosDeCifra(calculo: CalculoIdea, { cifra, multiplicador = 1 }: CifraCitada): string[] {
  const valores = lecturas(cifra).map((l) => Number(l) * multiplicador);
  const entradas = Object.entries(calculo.operandos ?? {});
  const exacta = entradas.find(([resultado]) => valores.includes(Number(resultado)));
  return (exacta ?? entradas.find(([resultado]) => esRedondeoDe({ ...calculo, cifras: [resultado] }, cifra, multiplicador)))?.[1] ?? [];
}

/** Un factor de la cuenta y no un dato: el IVA de 1.19, los 10 meses, el 100 de un porcentaje. Los de dos dígitos salen por azar en cualquier documento. */
const esFactor = (numero: string) => Number(numero) < 100 || /^10+$/.test(numero);

/**
 * De qué cuenta salió una cifra, o undefined. Tiene que ser el mismo número:
 * sin separadores, «7,1» se confundía con el 71 de una sede. En millones vale
 * su redondeo: «$2.007 millones» sale de una cuenta que dio 2.007.429.998. De
 * una que salió de varias cuentas queda la más reciente.
 */
function buscadorDeCuentas(calculos: readonly CalculoIdea[]) {
  const cuentas = new Map(
    calculos.flatMap((c) =>
      c.cifras.flatMap((cifra) => (digitos(cifra).length >= MIN_DIGITOS_CUENTA || c.cifras.length <= POCAS_CIFRAS ? [[Number(cifra), c] as const] : [])),
    ),
  );
  return (cifra: string, multiplicador?: number) =>
    multiplicador
      ? calculos.findLast((c) => esRedondeoDe(c, cifra, multiplicador))
      : lecturas(cifra).map((l) => cuentas.get(Number(l))).find(Boolean);
}

/**
 * Las cifras que no se pudieron cotejar porque su fuente no es un archivo del
 * expediente. Si una salió de una cuenta se dice sobre qué documento: la
 * cifra está bien y lo que falla es la cita. Null si no hay.
 */
export function textoSinCotejar(citadas: readonly CifraCitada[], calculos: readonly CalculoIdea[] = []): string | null {
  if (!citadas.length) return null;
  const cuentaDe = buscadorDeCuentas(calculos);
  const conCuenta = ({ cifra, multiplicador }: CifraCitada) => {
    const cuenta = cuentaDe(cifra, multiplicador);
    return cuenta?.documentos.length ? `${cifra} (la calculó ${cuenta.herramienta} sobre ${cuenta.documentos.join(", ")})` : cifra;
  };
  const porFuente = Map.groupBy(citadas, (c) => c.fuentes.map((f) => `[${f.fuente}] ${f.documento}`).join(" y "));
  const lineas = [...porFuente].map(([fuente, cs]) => `- ${fuente}: ${cs.map(conCuenta).join(", ")}`);
  return `=== CIFRAS SIN COTEJAR: SU FUENTE NO ES UN ARCHIVO DEL EXPEDIENTE ===\n${lineas.join("\n")}`;
}

/** Una cita que se cambió porque sus cifras no estaban en el documento citado. */
export type CorreccionCita = { campo: string; antes: number[]; despues: number[]; cifras: string[] };

/** Aplica `cambiar` a cada texto del perfil con su ruta, sin tocar los campos que no llevan citas. */
function mapearConRuta(valor: unknown, cambiar: (texto: string, campo: string) => string, ruta: string[] = []): unknown {
  if (typeof valor === "string") return cambiar(valor, ruta.join("."));
  if (Array.isArray(valor)) return valor.map((v, i) => mapearConRuta(v, cambiar, [...ruta, String(i)]));
  if (valor && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor).map(([k, v]) => [k, ruta.length === 0 && SIN_CITAS.has(k) ? v : mapearConRuta(v, cambiar, [...ruta, k])]),
    );
  }
  return valor;
}

/**
 * Corrige las citas cuyas cifras no están en el documento citado pero sí en
 * otro documento de la lista de fuentes: «114 docentes [6]» pasa a «[1]» si
 * la cifra está en la fuente 1 y no en la 6. El modelo suele citar el
 * documento que trata el tema y no el que trae la cifra. Es literal, como el
 * cotejo: solo cambia una cita si cada cifra de su cláusula queda respaldada,
 * y deja la fuente original si respalda alguna. Una cifra que es un total de
 * las tablas del documento citado cuenta como respaldada: los 700 portátiles
 * sumados de su hoja pasaban a una cotización donde el 700 salía por azar. Una cita con una fuente web o
 * sin texto extraído no se toca: no se puede saber qué dice.
 */
export function corregirCitas(
  perfil: PerfilIdea,
  textoDe: (documento: string) => string | null,
): { perfil: PerfilIdea; correcciones: CorreccionCita[] } {
  const cifrasDe = perfil.fuentes.map((f) => {
    const documento = !f.url && f.documento?.trim() ? f.documento.trim() : null;
    const texto = documento ? textoDe(documento) : null;
    return texto ? new Set([...numerosDeDocumento(texto)].flatMap((m) => lecturasDeDocumento(m[0]))) : null;
  });
  // Solo para las fuentes citadas: una fuente nueva tiene que traer la cifra escrita.
  const totales = new Map<number, Map<string, string>>();
  const totalesDe = (n: number) => {
    if (!totales.has(n)) totales.set(n, totalesDelTexto(textoDe(perfil.fuentes[n - 1].documento!.trim()) ?? ""));
    return totales.get(n)!;
  };
  const correcciones: CorreccionCita[] = [];

  const corregido = mapearConRuta(perfil, (texto, campo) => {
    let desde = 0;
    return texto.replace(CITAS_PEGADAS, (cita: string, posicion: number) => {
      const tramo = texto.slice(desde, posicion);
      const inicioFrase = Math.max(tramo.lastIndexOf(". "), tramo.lastIndexOf("\n"));
      const clausula = inicioFrase >= 0 ? tramo.slice(inicioFrase + 1) : tramo;
      desde = posicion + cita.length;
      const citadas = fuentesDeCita(cita);
      const cifras = [...new Set([...clausula.matchAll(NUMERO)].map((m) => m[0]).filter((c) => digitos(c).length > 1))];
      if (!cifras.length || citadas.some((n) => !cifrasDe[n - 1])) return cita;

      const respalda = (n: number, c: string) => lecturas(c).some((l) => cifrasDe[n - 1]!.has(l) || (citadas.includes(n) && totalesDe(n).has(l)));
      let sueltas = cifras.filter((c) => !citadas.some((n) => respalda(n, c)));
      if (!sueltas.length) return cita;

      // Agrega primero la fuente que respalda más cifras sueltas, hasta cubrirlas todas.
      const agregadas: number[] = [];
      while (sueltas.length) {
        let mejor: { n: number; cubre: number } | null = null;
        cifrasDe.forEach((cifrasFuente, i) => {
          const n = i + 1;
          if (!cifrasFuente || citadas.includes(n) || agregadas.includes(n)) return;
          const cubre = sueltas.filter((c) => lecturas(c).some((l) => cifrasFuente.has(l))).length;
          if (cubre > 0 && (!mejor || cubre > mejor.cubre)) mejor = { n, cubre };
        });
        if (!mejor) return cita;
        const { n } = mejor;
        agregadas.push(n);
        sueltas = sueltas.filter((c) => !respalda(n, c));
      }

      const quedan = citadas.filter((n) => cifras.some((c) => respalda(n, c)));
      const despues = [...quedan, ...agregadas].sort((a, b) => a - b);
      correcciones.push({ campo, antes: citadas, despues, cifras: cifras.filter((c) => !citadas.some((n) => respalda(n, c))) });
      // La fuente que se queda conserva su página.
      const lugares = new Map(partesDeCita(cita).flatMap((p) => (p.lugar ? [[p.fuente, p.lugar] as const] : [])));
      return escribirCita(despues.map((fuente) => ({ fuente, lugar: lugares.get(fuente) ?? null })));
    });
  }) as PerfilIdea;

  return { perfil: correcciones.length ? corregido : perfil, correcciones };
}
