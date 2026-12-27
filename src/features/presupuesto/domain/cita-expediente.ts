import { normalizarNombre } from "@/features/expediente/domain/organizar-expediente";

const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{1,5}$/i, "");
const sinCarpeta = (nombre: string) => nombre.split("/").at(-1)!;

/**
 * Las formas en que se puede nombrar un documento. El modelo suele omitir la
 * carpeta y cambiar las tildes. Sin carpeta ni extensión, un nombre de una
 * sola palabra ("Presupuesto.pdf") se confunde con el texto de la cita: ese
 * tiene que venir con una de las dos.
 */
function formas(documento: string): string[] {
  const archivo = sinCarpeta(documento);
  const corto = normalizarNombre(sinExtension(archivo));
  const enCarpeta = archivo !== documento;
  return [
    normalizarNombre(sinExtension(documento)),
    normalizarNombre(archivo),
    ...(!enCarpeta || corto.includes(" ") ? [corto] : []),
  ].filter((n) => n.length >= 3);
}

/**
 * Si una referencia nombra un documento del expediente. El modelo también
 * cita la norma o la ficha, y eso no hace a una cifra del expediente: cuenta
 * como de Hugo, con la cita.
 */
export function citaDelExpediente(documentos: readonly string[]) {
  const nombres = documentos.flatMap(formas);
  return (ref: string | null) => {
    if (!ref?.trim()) return false;
    const texto = ` ${normalizarNombre(ref)} `;
    return nombres.some((n) => texto.includes(` ${n} `));
  };
}
