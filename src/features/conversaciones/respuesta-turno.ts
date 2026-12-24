/**
 * Desde este largo, lo que Hugo escribe antes de llamar a una herramienta es
 * respuesta y no un anuncio ("voy a buscar en el manual"). Un anuncio cabe en
 * una o dos frases. Una respuesta con hallazgos y fuentes pasa de largo.
 */
export const LARGO_MINIMO_RESPUESTA = 280;

/** Qué parte del texto anterior tiene que volver a salir para tomar el nuevo como otra redacción de lo mismo. */
const PARTE_REPETIDA = 0.5;

/** Las herramientas que acompañan la respuesta: lo que Hugo escribió antes de llamarlas es para el equipo, aunque sea corto. */
export const ACOMPANAN: ReadonlySet<string> = new Set(["sugerirRespuestas", "anotarHallazgos"]);

/**
 * Si Hugo ya terminó el turno: en un mismo paso contestó y dejó los botones.
 * Sin este corte, el modelo recibe el resultado de la herramienta, tiene que
 * escribir otra vez y le agrega a la respuesta una frase de relleno ("dime
 * cuál prefieres"). Si una llamada falló, sigue, para que la corrija.
 */
export function contestoYSugirio(paso: { text: string; toolCalls: readonly { toolName: string }[]; toolResults: readonly unknown[] } | undefined): boolean {
  if (!paso?.text.trim() || paso.toolResults.length < paso.toolCalls.length) return false;
  return paso.toolCalls.some((l) => l.toolName === "sugerirRespuestas") && paso.toolCalls.every((l) => ACOMPANAN.has(l.toolName));
}

/** Los pares de palabras seguidas de un texto, sin signos ni formato. */
function pares(texto: string): Set<string> {
  const palabras = texto.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(palabras.slice(1).map((p, i) => `${palabras[i]} ${p}`));
}

/**
 * Si `nuevo` vuelve a contar lo de `anterior`: es de un largo parecido o mayor
 * y repite buena parte de sus frases. Una nota final corta no lo es.
 */
function reescribe(nuevo: string, anterior: string): boolean {
  if (nuevo.length < anterior.length * PARTE_REPETIDA) return false;
  const deAntes = pares(anterior);
  if (deAntes.size === 0) return false;
  const deAhora = pares(nuevo);
  return [...deAntes].filter((p) => deAhora.has(p)).length / deAntes.size >= PARTE_REPETIDA;
}

/**
 * Arma la respuesta al equipo a medida que llega el texto de un turno con
 * herramientas. Los anuncios cortos antes de una herramienta se descartan.
 * Un texto largo se conserva aunque después venga una herramienta: el modelo
 * a veces contesta y luego verifica algo, y lo que escribe al final es solo
 * una nota (docs/incidentes/2026-12-respuesta-descartada-por-herramienta-final.md).
 * Si en cambio vuelve a escribir la respuesta entera, queda solo la última.
 * `limpiar` quita de cada texto lo que no es para el equipo. Va antes de
 * comparar: un cierre interno que repite la respuesta la hacía pasar por
 * reescrita y la borraba.
 */
export function respuestaDelTurno(limpiar: (texto: string) => string = (texto) => texto) {
  const guardados: string[] = [];
  let actual = "";
  const texto = () => {
    const partes = [...guardados, limpiar(actual).trim()].filter(Boolean);
    return partes.filter((p, i) => !partes.slice(i + 1).some((posterior) => reescribe(posterior, p))).join("\n\n");
  };
  return {
    /** Suma un fragmento de texto y devuelve la respuesta acumulada. */
    escribir(fragmento: string) {
      actual += fragmento;
      return texto();
    },
    /** Llegó una herramienta: el texto en curso se guarda si es respuesta o se descarta si es un anuncio. */
    herramienta() {
      const escrito = limpiar(actual).trim();
      if (escrito.length >= LARGO_MINIMO_RESPUESTA) guardados.push(escrito);
      actual = "";
      return texto();
    },
    /** Llegó una herramienta que acompaña la respuesta (sugerir botones): lo escrito se conserva aunque sea corto. */
    acompanar() {
      const escrito = limpiar(actual).trim();
      if (escrito) guardados.push(escrito);
      actual = "";
    },
    texto,
  };
}
