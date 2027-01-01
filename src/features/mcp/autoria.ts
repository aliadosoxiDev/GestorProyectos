import type { EdicionFase } from "@/db/schema";
import { normalizarCita } from "@/features/agentes/domain/soportes";

/**
 * Qué palabras de un documento técnico escribió Claude, siguiendo cada cambio
 * de un párrafo desde el primero. Atribuirle el párrafo entero le impedía
 * revisar lo de Hugo, y comparar solo el texto agregado dejaba pasar una cita
 * que empezaba una palabra antes.
 */

type Palabras = { capitulo: string; palabras: string[]; deClaude: boolean[] };

/** Las palabras de `despues` que ya estaban en `antes`, en orden: a cuál corresponde cada una, o -1. */
function emparejar(antes: readonly string[], despues: readonly string[]): number[] {
  const largo = Array.from({ length: antes.length + 1 }, () => new Uint16Array(despues.length + 1));
  for (let i = antes.length - 1; i >= 0; i--) {
    for (let j = despues.length - 1; j >= 0; j--) largo[i][j] = antes[i] === despues[j] ? largo[i + 1][j + 1] + 1 : Math.max(largo[i + 1][j], largo[i][j + 1]);
  }
  const pareja = new Array<number>(despues.length).fill(-1);
  for (let i = 0, j = 0; i < antes.length && j < despues.length; ) {
    if (antes[i] === despues[j]) pareja[j++] = i++;
    else if (largo[i + 1][j] >= largo[i][j + 1]) i++;
    else j++;
  }
  return pareja;
}

const partir = (texto: string) => normalizarCita(texto).split(" ").filter(Boolean);

/** Los textos que Claude tocó y cómo quedaron. `ediciones` van del primero al último, sin las deshechas. */
export function textosDeClaude(
  ediciones: readonly { deClaude: boolean; edicion: readonly EdicionFase[] }[],
  formulacionId: string,
  resolver: (texto: string) => string,
): Palabras[] {
  const textos = new Map<string, Palabras>();
  for (const { deClaude, edicion } of ediciones) {
    for (const e of edicion) {
      if (e.tipo !== "capitulo" || e.formulacionId !== formulacionId) continue;
      for (const { antes, despues } of e.fragmentos) {
        const previas = antes === null ? [] : partir(resolver(antes));
        const clave = (palabras: readonly string[]) => `${e.capitulo}\n${palabras.join(" ")}`;
        const conocido = textos.get(clave(previas));
        textos.delete(clave(previas));
        if (despues === null) continue;
        const palabras = partir(resolver(despues));
        const marcas = emparejar(previas, palabras).map((i) => (i === -1 ? deClaude : (conocido?.deClaude[i] ?? false)));
        if (marcas.some(Boolean)) textos.set(clave(palabras), { capitulo: e.capitulo, palabras, deClaude: marcas });
      }
    }
  }
  return [...textos.values()];
}

const todas = (texto: string, buscar: string) => {
  const sitios: number[] = [];
  for (let en = texto.indexOf(buscar); buscar && en !== -1; en = texto.indexOf(buscar, en + 1)) sitios.push(en);
  return sitios;
};

/** Si una frase de la pieza incluye palabras que escribió Claude. Una que también está en otra parte, escrita por Hugo, no cuenta. */
export function tocaLoDeClaude(pieza: string, frase: string, textos: readonly Palabras[]): boolean {
  const normal = normalizarCita(pieza);
  const buscada = normalizarCita(frase);
  const suyos = textos.flatMap((t) =>
    todas(normal, t.palabras.join(" ")).flatMap((inicio) => {
      let en = inicio;
      return t.palabras.flatMap((p, i) => {
        const tramo = { desde: en, hasta: en + p.length };
        en = tramo.hasta + 1;
        return t.deClaude[i] ? [tramo] : [];
      });
    }),
  );
  const sitios = todas(normal, buscada);
  return sitios.length > 0 && sitios.every((s) => suyos.some((t) => t.desde < s + buscada.length && t.hasta > s));
}
