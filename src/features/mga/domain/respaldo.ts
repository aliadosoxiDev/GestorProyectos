import type { Dato, Respaldo } from "@/db/schema/modelos-mga";
import type { ValorMagnitud } from "./operaciones";

/**
 * El número que una cita debe traer para respaldar una cifra: la cantidad de
 * la magnitud o el valor. Null si la cifra está vacía.
 */
export function numeroDe(valor: number | ValorMagnitud | null): number | null {
  if (valor === null) return null;
  return typeof valor === "number" ? valor : valor.cantidad;
}

/**
 * Las formas en que un número suele aparecer en un documento colombiano: 1.234,
 * 1234, 1 234 y, con decimales, 12,5 o 12.5.
 */
export function formasDeNumero(n: number): string[] {
  const entero = Math.trunc(Math.abs(n));
  const decimales = Math.abs(n) - entero;
  const digitos = String(entero);
  const conPuntos = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const conEspacios = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const conComas = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const bases = [...new Set([digitos, conPuntos, conEspacios, conComas])];
  if (decimales === 0) return bases;
  const parte = String(Math.round(decimales * 100) / 100).slice(2);
  return bases.flatMap((b) => [`${b},${parte}`, `${b}.${parte}`]);
}

/**
 * Si el fragmento trae el número como número suelto (no como parte de otro
 * más largo: 387 no está en 1.387 ni en 3870). El código decide si la cita
 * respalda la cifra, no Hugo.
 */
export function fragmentoTraeNumero(fragmento: string, n: number): boolean {
  return formasDeNumero(n).some((forma) => {
    const escapado = forma.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\d.,])${escapado}(?![\\d]|[.,]\\d)`, "u").test(fragmento);
  });
}

/**
 * El respaldo de una cifra cuando una persona la escribe en el panel: queda
 * confirmada por ella. Si no cambió el valor, conserva la cita que tuviera.
 */
export function respaldoAlEditar(anterior: Dato<unknown>, valorNuevo: unknown, por: string): Respaldo {
  const mismo = JSON.stringify(anterior.valor) === JSON.stringify(valorNuevo);
  const cita = anterior.respaldo.tipo === "sin_respaldo" ? null : anterior.respaldo.cita;
  return { tipo: "confirmado", por, cita: mismo ? cita : null };
}

/** Los tres estados de respaldo, como los lee el equipo. */
export const NOMBRE_RESPALDO: Record<Respaldo["tipo"], string> = {
  con_fuente: "con fuente",
  confirmado: "confirmado",
  sin_respaldo: "sin respaldo",
};
