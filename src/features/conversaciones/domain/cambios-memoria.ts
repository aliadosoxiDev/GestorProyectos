import { z } from "zod";

const linea = z.number().int().nonnegative();

/** Lo que el modelo puede pedir al sumar un turno. El código lo aplica: lo que no nombra queda intacto. */
export const cambiosTurnoSchema = z.object({
  acuerdos: z.array(z.string()).describe("Primero, lo que el equipo decidió, fijó como condición, corrigió, cerró o dejó pendiente en este turno. Vacío si solo consultó."),
  cambios: z.array(
    z.object({
      cita: z.string().describe("Frase copiada tal cual del turno que justifica el cambio, de 3 a 15 palabras seguidas."),
      accion: z.enum(["agregar", "reemplazar", "quitar"]),
      linea: linea.describe("Número de la línea que se reemplaza o se quita. Al agregar, la línea después de la que va, o 0 para ponerla al final."),
      texto: z.string().describe("Texto nuevo de la línea, sin su número. Vacío al quitar."),
    }),
  ),
});
export type CambioTurno = z.infer<typeof cambiosTurnoSchema>["cambios"][number];

/** Lo que puede pedir al acortar. */
export const acortesSchema = z.object({
  abreviar: z.array(z.object({ linea, texto: z.string().describe("La misma línea en menos palabras, sin su número.") })),
  quitar: z.array(linea).describe("Números de línea, de la menos importante a la más importante."),
});
export type Acortes = z.infer<typeof acortesSchema>;

export const esTitulo = (texto: string) => /^(#{1,6}\s.+|\*\*[^*]+\*\*:?)$/.test(texto.trim());

/** Las líneas con texto, numeradas desde 1. Los títulos van marcados porque no se cambian. Las de `ocultas` no se muestran, pero conservan su número. */
export function numerarLineas(resumen: string, ocultas: ReadonlySet<string> = new Set()) {
  return resumen
    .split("\n")
    .filter((l) => l.trim())
    .map((texto, i) => (esTitulo(texto) ? { linea: i + 1, titulo: texto } : { linea: i + 1, texto, caracteres: texto.length }))
    .filter((l) => l.texto === undefined || !ocultas.has(l.texto));
}

/** Por cada línea del resumen, lo que queda en su lugar: nada, una línea o varias. */
type Partes = string[][];

function abrir(resumen: string) {
  const lineas = resumen ? resumen.split("\n") : [];
  const posiciones = lineas.flatMap((l, i) => (l.trim() ? [i] : []));
  return { lineas, partes: lineas.map((l) => [l]) as Partes, posicion: (n: number): number | undefined => posiciones[n - 1] };
}

/** Une las partes y quita los títulos cuya sección se quedó sin líneas por estos cambios. */
function cerrar(lineas: string[], partes: Partes) {
  const vacias = new Set<number>();
  lineas.forEach((l, i) => {
    if (!esTitulo(l)) return;
    let fin = i + 1;
    while (fin < lineas.length && !esTitulo(lineas[fin])) fin++;
    const tenia = lineas.slice(i + 1, fin).some((x) => x.trim());
    const queda = partes[i].length > 1 || partes.slice(i + 1, fin).flat().some((x) => x.trim());
    if (tenia && !queda) vacias.add(i);
  });
  return partes.flatMap((p, i) => (vacias.has(i) ? [] : p)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const plano = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Aplica los cambios que se apoyan en una frase del turno. Sin esa frase el
 * modelo aprovechaba cualquier turno para resumir o borrar lo anterior. Un
 * agregado con un número de línea que no existe va al final, para no perderlo.
 */
export function aplicarTurno(resumen: string, cambios: CambioTurno[], textoTurno: string) {
  const { lineas, partes, posicion } = abrir(resumen);
  const turno = ` ${plano(textoTurno)} `;
  const alFinal: string[] = [];
  const agregadas = new Map<number, string[]>();
  for (const { cita, accion, linea, texto } of cambios) {
    const frase = plano(cita);
    if (frase.split(" ").length < 3 || !turno.includes(` ${frase} `)) continue;
    const limpio = texto.trim();
    const i = posicion(linea);
    if (accion === "agregar") {
      if (!limpio) continue;
      if (i === undefined) alFinal.push(limpio);
      else agregadas.set(i, [...(agregadas.get(i) ?? []), limpio]);
    } else if (i !== undefined && !esTitulo(lineas[i])) {
      if (accion === "quitar") partes[i] = [];
      else if (limpio) partes[i] = [limpio];
    }
  }
  for (const [i, textos] of agregadas) partes[i] = [...partes[i], ...textos];
  return [cerrar(lineas, partes), alFinal.join("\n")].filter(Boolean).join("\n\n");
}

const cifras = (texto: string) => texto.match(/\d+(?:[.,]\d+)*/g) ?? [];

/** Una línea abreviada vale si es más corta y conserva las mismas cifras. */
function abrevia(antes: string, despues: string) {
  const previas = new Set(cifras(antes));
  const nuevas = new Set(cifras(despues));
  return despues.length < antes.length && previas.size === nuevas.size && [...nuevas].every((c) => previas.has(c));
}

/**
 * Acorta hasta `meta`: primero abrevia, sin perder cifras, y luego quita líneas
 * una por una solo mientras no quepa. El modelo pedía quitar mucho más de lo que
 * sobraba, y entre eso lo que acababa de entrar: las líneas `protegidas` no se tocan.
 */
export function aplicarAcortes(resumen: string, { abreviar, quitar }: Acortes, meta: number, protegidas: ReadonlySet<string> = new Set()) {
  const { lineas, partes, posicion } = abrir(resumen);
  const fija = (i: number) => esTitulo(lineas[i]) || protegidas.has(lineas[i]);
  for (const { linea, texto } of abreviar) {
    const i = posicion(linea);
    if (i !== undefined && !fija(i) && texto.trim() && abrevia(lineas[i], texto.trim())) partes[i] = [texto.trim()];
  }
  for (const n of quitar) {
    if (cerrar(lineas, partes).length <= meta) break;
    const i = posicion(n);
    if (i !== undefined && !fija(i)) partes[i] = [];
  }
  return cerrar(lineas, partes);
}
