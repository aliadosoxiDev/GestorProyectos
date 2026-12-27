import "server-only";
import { textoDeExcel } from "@/lib/documentos/texto-office";

/**
 * Los Excel que publican las entidades (anexos del DANE, listados de precios).
 * Vienen de una página cualquiera, así que se acota lo que se abre: el tamaño
 * del archivo y lo que ocuparía descomprimido, que un .xlsx es un zip.
 */
export const MAX_BYTES_LIBRO = 8 * 1024 * 1024;
const MAX_BYTES_DESCOMPRIMIDO = 200 * 1024 * 1024;

/** Filas y caracteres del encabezado que acompañan a cada fila encontrada. */
const MAX_FILAS_ENCABEZADO = 10;
const MAX_ENCABEZADO = 2_000;

/** Lo que declara el directorio del zip que ocupan sus archivos. 0 si no es un zip, como un .xls. */
export function tamanoDescomprimido(bytes: Uint8Array): number {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 4 || vista.getUint32(0, true) !== 0x04034b50) return 0;
  let total = 0;
  for (let i = 0; i + 46 <= bytes.length; i++) {
    if (bytes[i] === 0x50 && vista.getUint32(i, true) === 0x02014b50) total += vista.getUint32(i + 24, true);
  }
  return total;
}

/**
 * Un número como lo muestra Excel, con coma de miles, a la notación colombiana.
 * Sin esto, 283,197 personas se leería como 283 con decimales. Un punto sin
 * comas se deja: puede ser el código de un ítem ("1.1").
 */
function enNotacionColombiana(celda: string): string {
  const numero = celda.trim();
  const conMiles = /^(?:\$\s*)?\(?-?(?:\$\s*)?\d{1,3}(?:,\d{3})+(?:\.\d+)?\)?\s*%?$/.test(numero);
  if (conMiles) return numero.replace(/[.,]/g, (s) => (s === "," ? "." : ","));
  return /^-?0\.\d+\s*%?$/.test(numero) ? numero.replace(".", ",") : celda;
}

/** Un libro como hojas de texto, una fila por línea con sus celdas separadas por `|`. */
export function hojasDeLibro(bytes: Uint8Array): { nombres: string[]; textos: string[] } {
  if (bytes.length > MAX_BYTES_LIBRO || tamanoDescomprimido(bytes) > MAX_BYTES_DESCOMPRIMIDO) throw new Error("El Excel es demasiado grande");
  const hojas = textoDeExcel(bytes).split(/^## Hoja: /m).slice(1);
  if (!hojas.length) throw new Error("El Excel no tiene hojas");
  return {
    nombres: hojas.map((h) => h.split("\n", 1)[0].trim()),
    textos: hojas.map((h) =>
      h.split("\n").slice(1)
        .map((fila) => (fila.includes(" | ") ? fila.split(" | ").map(enNotacionColombiana).join(" | ") : fila))
        .join("\n").trim(),
    ),
  };
}

const ES_CIFRA = /^\$?\s*-?\d[\d.,]*\s*%?$/;
const ES_ANIO = /^(?:19|20)\d{2}$/;

/** Las filas de arriba de la hoja, hasta la primera con dos cifras o más: el título y los nombres de las columnas. */
export function encabezadoDeHoja(texto: string): string {
  const filas = texto.split("\n");
  const datos = filas.findIndex((f) => f.split("|").map((c) => c.trim()).filter((c) => ES_CIFRA.test(c) && !ES_ANIO.test(c)).length >= 2);
  return filas.slice(0, Math.min(datos < 0 ? 1 : datos, MAX_FILAS_ENCABEZADO)).join("\n").slice(0, MAX_ENCABEZADO);
}
