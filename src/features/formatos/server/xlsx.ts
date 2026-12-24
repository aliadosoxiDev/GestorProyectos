import "server-only";
import * as XLSX from "xlsx";
import type { HojaFormato } from "../domain/catalogo";
import type { EscrituraCelda } from "@/lib/documentos/escribir-xlsx";

/**
 * Lectura de los formatos en Excel de la ART y qué celdas se pueden escribir.
 * Los escribe `src/lib/documentos/escribir-xlsx.ts`.
 */

/** Por qué no se escribió una celda. */
export type CeldaRechazada = EscrituraCelda & { motivo: string };

/** Textos de las plantillas que marcan un dato por llenar y se pueden reemplazar. */
const MARCADOR = /^\s*(<[^>]*>|\.{3,}|…+|x{3,}|_{3,}|\s*Indique [^]*)\s*$/i;

/** Rango en notación A1 (`B3:C23`) o una sola celda. */
type Rango = { s: { r: number; c: number }; e: { r: number; c: number } };

const dentro = (rango: Rango, r: number, c: number) => r >= rango.s.r && r <= rango.e.r && c >= rango.s.c && c <= rango.e.c;

function hojaDe(libro: XLSX.WorkBook, nombre: string) {
  const real = libro.SheetNames.find((n) => n.trim() === nombre.trim());
  return real ? { real, hoja: libro.Sheets[real] } : null;
}

/**
 * Las hojas del formato que no están en el archivo. La ART publica versiones
 * nuevas de sus formatos: si una cambia el nombre de una hoja, el llenado no
 * debe saltársela en silencio.
 */
export function hojasFaltantes(bytes: Uint8Array, hojas: HojaFormato[]): string[] {
  // Solo los nombres: sin leer las celdas de cada hoja.
  const { SheetNames } = XLSX.read(bytes, { bookSheets: true });
  const presentes = new Set(SheetNames.map((n) => n.trim()));
  return hojas.map(({ nombre }) => nombre.trim()).filter((nombre) => !presentes.has(nombre));
}

/** Texto de una celda tal como lo vería una persona. */
function textoCelda(celda: XLSX.CellObject | undefined) {
  if (!celda || celda.v == null) return "";
  return String(celda.w ?? celda.v).trim();
}

/**
 * El formato como texto para el modelo: cada hoja con sus celdas no vacías
 * por fila, las combinadas y las celdas con fórmula (que no se tocan).
 */
export function textoCuadricula(bytes: Uint8Array, hojas: HojaFormato[]) {
  const libro = XLSX.read(bytes, { cellFormula: true });
  const bloques: string[] = [];
  for (const { nombre, hastaFila } of hojas) {
    const encontrada = hojaDe(libro, nombre);
    if (!encontrada) continue;
    const { hoja } = encontrada;
    const rango = XLSX.utils.decode_range(hoja["!ref"] ?? "A1:A1");
    const ultima = Math.min(rango.e.r, (hastaFila ?? Infinity) - 1);
    const lineas = [`## Hoja "${nombre.trim()}"`];
    const combinadas = (hoja["!merges"] ?? []).filter((m) => m.s.r <= ultima).map((m) => XLSX.utils.encode_range(m));
    if (combinadas.length > 0) lineas.push(`Celdas combinadas (se escribe en la primera): ${combinadas.join(" ")}`);
    for (let r = rango.s.r; r <= ultima; r++) {
      const celdas: string[] = [];
      for (let c = rango.s.c; c <= rango.e.c; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        const celda = hoja[ref] as XLSX.CellObject | undefined;
        if (celda?.f) celdas.push(`${ref}=[fórmula]`);
        else {
          const texto = textoCelda(celda);
          if (texto) celdas.push(`${ref}=${JSON.stringify(texto.length > 300 ? `${texto.slice(0, 300)}…` : texto)}`);
        }
      }
      if (celdas.length > 0) lineas.push(`Fila ${r + 1}: ${celdas.join(" | ")}`);
    }
    bloques.push(lineas.join("\n"));
  }
  return bloques.join("\n\n");
}

/**
 * Decide qué escrituras se aplican: solo en las hojas del formato, nunca sobre
 * una fórmula ni sobre un rótulo de la plantilla. Una celda dentro de una
 * combinada se lleva a la primera. Se puede sobrescribir una celda con
 * marcador (`<...>`, `……`, `XXX`) o dentro de los rangos `reemplazables`
 * (datos de ejemplo que trae la plantilla).
 */
export function filtrarEscrituras(
  bytes: Uint8Array,
  hojas: HojaFormato[],
  escrituras: EscrituraCelda[],
  reemplazables: Record<string, string[]> = {},
) {
  const libro = XLSX.read(bytes, { cellFormula: true });
  const aceptadas = new Map<string, EscrituraCelda>();
  const rechazadas: CeldaRechazada[] = [];

  for (const escritura of escrituras) {
    const config = hojas.find((h) => h.nombre.trim() === escritura.hoja.trim());
    const encontrada = config && hojaDe(libro, config.nombre);
    if (!config || !encontrada) {
      rechazadas.push({ ...escritura, motivo: "La hoja no es del formato" });
      continue;
    }
    const { hoja } = encontrada;
    let pos: { r: number; c: number };
    try {
      pos = XLSX.utils.decode_cell(escritura.celda.trim().toUpperCase());
      if (pos.r < 0 || pos.c < 0 || Number.isNaN(pos.r) || Number.isNaN(pos.c)) throw new Error();
    } catch {
      rechazadas.push({ ...escritura, motivo: "Celda inválida" });
      continue;
    }
    if (config.hastaFila && pos.r + 1 > config.hastaFila) {
      rechazadas.push({ ...escritura, motivo: "Fuera de las filas del formato" });
      continue;
    }
    const combinada = (hoja["!merges"] ?? []).find((m) => dentro(m, pos.r, pos.c));
    if (combinada) pos = combinada.s;
    const ref = XLSX.utils.encode_cell(pos);
    const actual = hoja[ref] as XLSX.CellObject | undefined;
    if (actual?.f) {
      rechazadas.push({ ...escritura, celda: ref, motivo: "Tiene una fórmula" });
      continue;
    }
    const texto = textoCelda(actual);
    const reemplazable = (reemplazables[config.nombre.trim()] ?? []).some((r) => dentro(XLSX.utils.decode_range(r), pos.r, pos.c));
    if (texto && !reemplazable && !MARCADOR.test(texto)) {
      rechazadas.push({ ...escritura, celda: ref, motivo: "Es un rótulo de la plantilla" });
      continue;
    }
    aceptadas.set(`${encontrada.real}!${ref}`, { hoja: encontrada.real, celda: ref, valor: escritura.valor });
  }
  return { aceptadas: [...aceptadas.values()], rechazadas };
}
