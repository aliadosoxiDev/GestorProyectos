import type { Veredicto } from "@/db/schema";
import { extractosConNumero } from "@/features/mga/domain/respaldo";

type Cita = { documento: string; fragmento: string };
/** Lo que Hugo recibió de un documento en el turno. `pasaje`: vino de una búsqueda y no de abrir el documento. */
export type Lectura = { documento: string; texto: string; paginas: string | null; pasaje?: boolean };

/**
 * El texto extraído de un PDF trae ligaduras («ﬁ»), guiones blandos, palabras
 * cortadas al final de la línea y comillas tipográficas que Hugo no siempre
 * copia igual. Se normalizan los dos lados para no rechazar una cita correcta.
 */
export const normalizarCita = (texto: string) =>
  texto
    .normalize("NFKC")
    .replace(/\u00AD/gu, "")
    .replace(/(\p{Ll})-\s+(\p{Ll})/gu, "$1$2")
    .replace(/[“”«»„]/gu, '"')
    .replace(/[‘’‚]/gu, "'")
    .replace(/\s+/gu, " ")
    .trim();

const recorte = (texto: string) => (texto.length > 80 ? `${texto.slice(0, 80)}...` : texto);

/**
 * Solo cuentan los tramos que Hugo leyó en este turno. El veredicto de un
 * requisito mira el documento, así que un pasaje suelto de la búsqueda no
 * basta. El cotejo verifica la cita, no su interpretación.
 */
export function cotejarSoportes(veredicto: Veredicto, citas: Cita[], lecturas: Lectura[]) {
  if (veredicto !== "no_cumple" && !citas.length) {
    return { error: "Lee el soporte con leerDocumentoExpediente y cita el fragmento que respalda el veredicto." };
  }
  const documentos = new Set<string>();
  const referencias: string[] = [];
  for (const { documento, fragmento } of citas) {
    const cita = normalizarCita(fragmento);
    if (cita.length < 12) return { error: `La cita de "${documento}" es muy corta. Copia una frase del soporte de al menos 12 caracteres.` };
    const leidas = lecturas.filter((l) => l.documento === documento && !l.pasaje);
    if (!leidas.length) {
      return { error: `"${documento}" no se leyó en este turno. Léelo con leerDocumentoExpediente y usa el nombre exacto que devuelve.` };
    }
    const lectura = leidas.find((l) => normalizarCita(l.texto).includes(cita));
    if (!lectura) {
      return { error: `La cita «${recorte(cita)}» no está en lo leído de "${documento}". Copia el fragmento tal cual o lee el tramo que lo contiene.` };
    }
    documentos.add(documento);
    const paginas = lectura.paginas ? ` (lectura de pág. ${lectura.paginas})` : "";
    referencias.push(`${documento}${paginas}, «${cita}»`);
  }
  return { documentos: [...documentos], referencias };
}

const MARCA_PAGINA = /^\[Página (\d+)\]$/gmu;
const MARCA_PAGINA_ENTERA = /^\[Página \d+\]$/mu;

/** Primera página de "3" o "3 a 5". */
const primeraPagina = (paginas: string | null) => {
  const n = paginas ? Number.parseInt(paginas, 10) : Number.NaN;
  return Number.isFinite(n) ? n : null;
};

/**
 * La página de una cita dentro de lo que se leyó: la de la última marca
 * `[Página N]` antes del tramo que la contiene o, sin marcas antes, la primera
 * de la lectura.
 */
function paginaDeCita(lectura: Lectura, cita: string): number | null {
  const marcas = [...lectura.texto.matchAll(MARCA_PAGINA)];
  const tramos = [{ pagina: primeraPagina(lectura.paginas), desde: 0 }, ...marcas.map((m) => ({ pagina: Number(m[1]), desde: m.index }))];
  for (const [i, tramo] of tramos.entries()) {
    const hasta = tramos[i + 1]?.desde ?? lectura.texto.length;
    if (normalizarCita(lectura.texto.slice(tramo.desde, hasta)).includes(cita)) return tramo.pagina;
  }
  // La cita cruza un salto de página: la del tramo donde empieza.
  const inicio = cita.slice(0, 40);
  for (const [i, tramo] of tramos.entries()) {
    const hasta = tramos[i + 1]?.desde ?? lectura.texto.length;
    if (normalizarCita(lectura.texto.slice(tramo.desde, hasta)).includes(inicio)) return tramo.pagina;
  }
  return primeraPagina(lectura.paginas);
}

/**
 * Verifica que una cita esté en lo que Hugo leyó en este turno, con las mismas
 * reglas que `cotejarSoportes`, y dice en qué página está. Para respaldar una
 * cifra con su fuente: aquí también sirven los pasajes de la búsqueda, que son
 * texto literal del documento.
 */
export function ubicarCita(documento: string, fragmento: string, lecturas: readonly Lectura[]): { fragmento: string; pagina: number | null } | { error: string } {
  const leidas = lecturas.filter((l) => l.documento === documento);
  if (!leidas.length) return { error: `"${documento}" no se leyó en este turno. Léelo con leerDocumentoExpediente o busca el dato con buscarEnExpediente, y usa el nombre exacto que devuelven.` };
  const cita = normalizarCita(fragmento);
  if (cita.length < 12) return { error: `La cita de "${documento}" es muy corta. Copia una frase del soporte de al menos 12 caracteres.` };
  const lectura = leidas.find((l) => normalizarCita(l.texto).includes(cita));
  if (!lectura) return { error: `La cita «${recorte(cita)}» no está en lo leído de "${documento}". Copia el fragmento tal cual o lee el tramo que lo contiene.` };
  return { fragmento: cita, pagina: paginaDeCita(lectura, cita) };
}

/** Cuántos pasajes se le ofrecen a Hugo para que elija. */
const MAX_PASAJES = 8;

/**
 * Los pasajes de un documento que traen el número, de lo que Hugo recibió en
 * el turno y en ese orden: leer más agrega al final y no cambia la numeración.
 */
export function pasajesConNumero(documento: string, numeros: readonly number[], lecturas: readonly Lectura[]): string[] {
  const pasajes: string[] = [];
  for (const { texto } of lecturas.filter((l) => l.documento === documento)) {
    for (const pagina of texto.split(MARCA_PAGINA_ENTERA)) {
      for (const extracto of numeros.flatMap((n) => extractosConNumero(pagina, n))) {
        const pasaje = normalizarCita(extracto);
        // La búsqueda y la lectura traen el mismo sitio con cortes distintos.
        if (pasaje.length >= 12 && !pasajes.some((p) => p.includes(pasaje) || pasaje.includes(p))) pasajes.push(pasaje);
        if (pasajes.length === MAX_PASAJES) return pasajes;
      }
    }
  }
  return pasajes;
}
