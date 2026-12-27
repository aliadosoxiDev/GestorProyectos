/** Una llamada a herramienta con lo que devolvió, como la deja el AI SDK. */
type Llamada = { toolName: string; input?: unknown; output?: unknown };

/** Cómo empieza el aviso. */
const INICIO_AVISO_WEB = "Cité sin abrir en este turno:";

const campo = (valor: unknown, clave: string): unknown =>
  valor && typeof valor === "object" ? (valor as Record<string, unknown>)[clave] : undefined;

/** Quita la puntuación que sigue a una URL en una frase. Un paréntesis solo se quita si no abrió dentro de ella. */
function sinCierre(url: string): string {
  let limpia = url;
  for (;;) {
    const ultimo = limpia.at(-1) ?? "";
    const sobra = ultimo === ")" ? limpia.split(")").length > limpia.split("(").length : /[.,;:!?*_'"»”]/.test(ultimo);
    if (!sobra) return limpia;
    limpia = limpia.slice(0, -1);
  }
}

/** Las direcciones web de un texto, en orden y sin repetir. */
export function urlsDe(texto: string): string[] {
  return [...new Set([...texto.matchAll(/https?:\/\/[^\s<>\]`|\\"]+/gi)].map((m) => sinCierre(m[0].split("](")[0])))];
}

/** La misma página escrita de otra forma: sin protocolo, `www.`, ancla, barra final ni codificación. */
function clave(url: string): string {
  let plana = url;
  try {
    plana = decodeURIComponent(url);
  } catch {
    // Un % suelto: se compara como está.
  }
  return plana.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
}

/**
 * Un mensaje anterior de Hugo sin las páginas que su propio aviso marcó. Haberlas
 * citado no las abrió: sin quitarlas, al repetirlas perderían el aviso.
 */
function sinPaginasAvisadas(mensaje: string): string[] {
  const { respuesta, conAvisoWeb } = separarAvisoWeb(mensaje);
  if (!conAvisoWeb) return urlsDe(mensaje);
  const avisadas = new Set(urlsDe(mensaje.slice(respuesta.length)).map(clave));
  return urlsDe(respuesta).filter((u) => !avisadas.has(clave(u)));
}

/**
 * El aviso que lleva una respuesta que cita páginas web que Hugo no abrió, o
 * null. Del buscador solo ve un extracto, que puede ser viejo o de otro dato, y
 * a veces escribe una dirección que nadie le dio. En la primera medición, en
 * diciembre de 2026, 6 de 17 respuestas salieron del extracto.
 *
 * No avisa de lo que ya estaba en lo que leyó (`leido`, el contexto y lo que
 * escribió el equipo), en un mensaje anterior de Hugo, ni de lo que devolvió otra herramienta,
 * como un conjunto de Datos Abiertos. Los enlaces dentro de una página leída no
 * cuentan como abiertos.
 */
export function avisoPaginasSinAbrir(
  texto: string,
  { abiertas, llamadas, leido = [], anteriores = [] }: {
    /** Las páginas cuyo texto recibió Hugo en el turno. */
    abiertas: Iterable<string>;
    llamadas: readonly Llamada[];
    leido?: readonly string[];
    anteriores?: readonly string[];
  },
): string | null {
  const citadas = urlsDe(texto);
  if (!citadas.length) return null;
  const conocidas = new Set([...abiertas, ...leido.flatMap(urlsDe), ...anteriores.flatMap(sinPaginasAvisadas)].map(clave));
  for (const { toolName, input, output } of llamadas) {
    if (toolName === "buscar_web" || toolName === "web_search") continue;
    if (toolName === "leer_pagina") {
      // La dirección que pidió puede redirigir a otra: valen las dos.
      if (!output || campo(output, "error")) continue;
      for (const url of [campo(input, "url"), campo(output, "url")]) if (typeof url === "string") conocidas.add(clave(url));
      continue;
    }
    for (const url of urlsDe(JSON.stringify(output ?? ""))) conocidas.add(clave(url));
  }
  const sinAbrir = [...new Map(citadas.map((u) => [clave(u), u])).entries()].filter(([c]) => !conocidas.has(c)).map(([, u]) => u);
  if (!sinAbrir.length) return null;
  return `${INICIO_AVISO_WEB} ${sinAbrir.join(", ")}. Si vas a usar un dato de ahí, pídeme que lo verifique en la página.`;
}

/** La respuesta sin el aviso de páginas y lo que vaya después, y si lo llevaba. */
export function separarAvisoWeb(texto: string): { respuesta: string; conAvisoWeb: boolean } {
  const corte = texto.lastIndexOf(`\n\n${INICIO_AVISO_WEB}`);
  return corte < 0 ? { respuesta: texto, conAvisoWeb: false } : { respuesta: texto.slice(0, corte), conAvisoWeb: true };
}
