import { esTitulo } from "./cambios-memoria";

/** Una línea del resumen mientras el equipo la corrige en el panel. */
export type Fila = {
  id: string;
  /** Como está guardada. Null si la agregó la persona. */
  original: string | null;
  texto: string;
  quitada: boolean;
  /** Llegó mientras la persona editaba, o es su versión de una línea que cambió entretanto. */
  marca?: "nueva" | "tuya";
};

export function abrirFilas(resumen: string): Fila[] {
  return resumen ? resumen.split("\n").map((texto) => ({ id: crypto.randomUUID(), original: texto, texto, quitada: false })) : [];
}

export const filaNueva = (texto = ""): Fila => ({ id: crypto.randomUUID(), original: null, texto, quitada: false });

/** Las líneas en blanco separan temas: se guardan, pero no se muestran. */
export const esSeparador = (fila: Fila) => fila.original !== null && !fila.original.trim();

/** Una línea que la persona dejó vacía cuenta como borrada. */
const borrada = (fila: Fila) => fila.quitada || (!esSeparador(fila) && !fila.texto.trim());
const tocada = (fila: Fila) => borrada(fila) || fila.texto !== fila.original;

/** El resumen que se guarda. Lo que nadie tocó queda idéntico. */
export function componerResumen(filas: Fila[]) {
  const texto = filas.filter((f) => !borrada(f)).map((f) => f.texto).join("\n");
  return filas.some(borrada) ? texto.replace(/\n{3,}/g, "\n\n").trim() : texto;
}

/** Cómo se lee una línea: sin las marcas de markdown del título o de la viñeta. */
export function presentarLinea(texto: string) {
  const titulo = esTitulo(texto);
  const limpio = texto.trim();
  return { titulo, texto: titulo ? limpio.replace(/^#{1,6}\s+/, "").replace(/^\*\*(.+?)\*\*:?$/, "$1") : limpio.replace(/^[-*]\s+/, "") };
}

/** Cada línea con el título que la cubre: el mismo texto en otra sección es otra línea. */
function claves(lineas: string[]) {
  let seccion = "";
  return lineas.map((l) => {
    if (esTitulo(l)) seccion = l;
    return `${seccion}\n${l}`;
  });
}

/**
 * Pasa los cambios de la persona a una versión más reciente. Una corrección
 * solo se aplica si su línea sigue idéntica, en su misma sección y es única. Si
 * no, su texto queda marcado junto a lo que llegó en ese lugar, y ella decide. Un borrado que ya no se
 * puede ubicar no se aplica: la línea que haya en su lugar se ve en la lista.
 */
export function combinarFilas(base: string, filas: Fila[], reciente: string): Fila[] {
  const previas = claves(base.split("\n"));
  const actuales = claves(reciente.split("\n"));
  const unica = (lista: string[], clave: string) => lista.filter((c) => c === clave).length === 1;
  const resultado = abrirFilas(reciente).map((f, i): Fila => (f.texto.trim() && !previas.includes(actuales[i]) ? { ...f, marca: "nueva" } : f));
  const sueltas: { fila: Fila; tras?: Fila; alFinal: boolean }[] = [];
  /** La última línea que sigue en su sitio: dice dónde iba la que ya no está. */
  let ancla: Fila | undefined;
  let linea = 0;
  for (const fila of filas) {
    if (fila.original === null) {
      if (!borrada(fila)) sueltas.push({ fila, alFinal: true });
      continue;
    }
    // Las filas que vienen de la base conservan su orden, aunque estén borradas.
    const clave = previas[linea++];
    if (unica(previas, clave) && unica(actuales, clave)) {
      ancla = resultado[actuales.indexOf(clave)];
      if (borrada(fila)) ancla.quitada = true;
      else ancla.texto = fila.texto;
    } else if (tocada(fila) && !borrada(fila)) sueltas.push({ fila: { ...fila, marca: "tuya" }, tras: ancla, alFinal: false });
  }
  // Al final, cuando ya se sabe qué texto queda en cada línea, para no dar por repetida una que cambió.
  for (const { fila, tras, alFinal } of sueltas) {
    if (resultado.some((f) => !borrada(f) && f.texto === fila.texto)) continue;
    let lugar = alFinal ? resultado.length : tras ? resultado.indexOf(tras) + 1 : 0;
    while (!alFinal && resultado[lugar]?.marca) lugar++;
    resultado.splice(lugar, 0, { ...filaNueva(fila.texto), marca: fila.marca });
  }
  return resultado;
}
