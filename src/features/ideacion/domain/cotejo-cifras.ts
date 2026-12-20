import type { PerfilIdea } from "@/db/schema";

/** Una cifra del perfil citada a un documento del expediente. */
export type CifraCitada = {
  /** Ruta del campo del perfil, como `poblacion.descripcion` o `causas.0`. */
  campo: string;
  /** La cifra como la escribió el perfil. */
  cifra: string;
  /** Posición de la fuente desde 1, como la cita [n]. */
  fuente: number;
  documento: string;
  /** La cláusula del perfil que respalda la cita, para elegir dónde aparece la cifra en el documento. */
  frase: string;
};

/** Lo que encontró el cotejo de una cifra en el texto del documento. */
export type CifraCotejada = CifraCitada & {
  /** null si el documento no tiene texto extraído: no se pudo cotejar. */
  encontrada: boolean | null;
  /** Unas líneas alrededor de la primera aparición, para que el validador vea qué dice el documento. */
  contexto: string | null;
};

/** Campos sin citas por regla del perfil. */
const SIN_CITAS = new Set(["nombre", "localizacion", "fuentes"]);
const CITA = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g;
/**
 * Un número con sus separadores: «58.000», «3,5», «45 123». El espacio solo
 * une grupos de tres cifras, para no juntar «2026 15».
 */
const NUMERO = /\d+(?:[.,']\d+|\s\d{3}(?!\d))*/g;
/** Ventana de contexto a cada lado de la cifra encontrada. */
const CONTEXTO = 160;
/** Cifras que se cotejan por idea: el resto no cambia el dictamen. */
export const MAX_CIFRAS = 40;

/** La cifra sin separadores ni ceros a la izquierda: «58.000», «58 000» y «58000» quedan iguales. */
const canonica = (numero: string) => numero.replace(/\D/g, "").replace(/^0+(?=\d)/, "");

/** Los textos del perfil con su ruta, sin los campos que no llevan citas. */
function textosDelPerfil(valor: unknown, ruta: string[] = []): { campo: string; texto: string }[] {
  if (typeof valor === "string") return [{ campo: ruta.join("."), texto: valor }];
  if (Array.isArray(valor)) return valor.flatMap((v, i) => textosDelPerfil(v, [...ruta, String(i)]));
  if (valor && typeof valor === "object") {
    return Object.entries(valor).flatMap(([k, v]) => (ruta.length === 0 && SIN_CITAS.has(k) ? [] : textosDelPerfil(v, [...ruta, k])));
  }
  return [];
}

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
    for (const cita of texto.matchAll(CITA)) {
      const tramo = texto.slice(desde, cita.index);
      const inicioFrase = Math.max(tramo.lastIndexOf(". "), tramo.lastIndexOf("\n"));
      const clausula = inicioFrase >= 0 ? tramo.slice(inicioFrase + 1) : tramo;
      desde = cita.index + cita[0].length;
      const fuentes = cita[1].split(",").map((n) => Number(n.trim()));
      const cifras = [...clausula.matchAll(NUMERO)].map((m) => m[0]).filter((c) => canonica(c).length > 1);
      for (const fuente of fuentes) {
        const documento = documentos[fuente - 1];
        if (!documento) continue;
        for (const cifra of cifras) {
          const clave = `${documento}\u0000${canonica(cifra)}`;
          if (vistas.has(clave)) continue;
          vistas.add(clave);
          citadas.push({ campo, cifra: cifra.trim(), fuente, documento, frase: clausula.trim() });
        }
      }
    }
  }
  // Las cifras largas primero: un "39" aparece en cualquier tabla, un "10.627" no.
  return citadas
    .map((c, i) => ({ c, i }))
    .sort((a, b) => canonica(b.c.cifra).length - canonica(a.c.cifra).length || a.i - b.i)
    .slice(0, MAX_CIFRAS)
    .map(({ c }) => c);
}

/** Apariciones que se miran por cifra para elegir la del contexto más parecido. */
const MAX_APARICIONES = 200;

/** Dónde aparece cada cifra en un texto, por su forma canónica. */
function indiceDeCifras(texto: string) {
  const indice = new Map<string, number[]>();
  for (const m of texto.matchAll(NUMERO)) {
    const clave = canonica(m[0]);
    const lista = indice.get(clave) ?? [];
    if (lista.length < MAX_APARICIONES) lista.push(m.index);
    indice.set(clave, lista);
  }
  return indice;
}

const palabras = (texto: string) =>
  new Set((texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().match(/[a-z]{4,}/g) ?? []));

/** La ventana alrededor de una posición, en una línea. */
const ventana = (texto: string, posicion: number) =>
  texto.slice(Math.max(0, posicion - CONTEXTO), posicion + CONTEXTO).replace(/\s+/g, " ").trim();

/**
 * Busca cada cifra citada en el texto extraído de su documento. Es literal: un
 * redondeo o una conversión (de pesos a millones) cuenta como no encontrada, y
 * lo decide el validador con el contexto. De las apariciones elige la que
 * comparte más palabras con la frase del perfil: en una tabla grande un número
 * corto aparece por azar. `textoDe` devuelve null si el documento no tiene
 * texto o no está en el expediente.
 */
export function cotejarCifras(citadas: readonly CifraCitada[], textoDe: (documento: string) => string | null): CifraCotejada[] {
  const leidos = new Map<string, { texto: string; indice: ReturnType<typeof indiceDeCifras> } | null>();
  return citadas.map((c) => {
    if (!leidos.has(c.documento)) {
      const texto = textoDe(c.documento);
      leidos.set(c.documento, texto ? { texto, indice: indiceDeCifras(texto) } : null);
    }
    const leido = leidos.get(c.documento);
    if (!leido) return { ...c, encontrada: null, contexto: null };
    const posiciones = leido.indice.get(canonica(c.cifra));
    if (!posiciones) return { ...c, encontrada: false, contexto: null };
    const buscadas = palabras(c.frase);
    let mejor = { contexto: ventana(leido.texto, posiciones[0]), comunes: -1 };
    for (const posicion of posiciones) {
      const contexto = ventana(leido.texto, posicion);
      const comunes = [...palabras(contexto)].filter((p) => buscadas.has(p)).length;
      if (comunes > mejor.comunes) mejor = { contexto, comunes };
    }
    return { ...c, encontrada: true, contexto: mejor.contexto };
  });
}

/** El cotejo como lo lee el validador. Null si no hay cifras citadas a documentos. */
export function textoCotejo(cotejadas: readonly CifraCotejada[]): string | null {
  if (!cotejadas.length) return null;
  const lineas = cotejadas.map((c) => {
    const base = `- Cifra "${c.cifra}" en ${c.campo}, citada a [${c.fuente}] ${c.documento}:`;
    if (c.encontrada === null) return `${base} el documento no tiene texto extraído, no se pudo cotejar.`;
    if (!c.encontrada) return `${base} NO aparece en el texto extraído del documento.`;
    return `${base} aparece. Contexto: "${c.contexto}"`;
  });
  return `=== COTEJO AUTOMÁTICO DE CIFRAS CON LOS DOCUMENTOS ===\n${lineas.join("\n")}`;
}
