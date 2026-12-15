import { MAX_CARACTERES_CRITERIOS } from "./schemas";

/**
 * El texto que escribe el modelo, con las reglas de los textos visibles: sin
 * rayas, semirrayas, punto y coma ni interpunto aunque se le hayan escapado.
 */
export function criteriosDelModelo(texto: string): string {
  return texto
    .replace(/[ \t]*[—–][ \t]*/g, ", ")
    .replace(/[ \t]*[;·][ \t]*/g, ". ")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_CARACTERES_CRITERIOS);
}
