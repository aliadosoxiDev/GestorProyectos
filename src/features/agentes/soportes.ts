import type { Veredicto } from "@/db/schema";

type Cita = { documento: string; fragmento: string };
export type Lectura = { documento: string; texto: string; paginas: string | null };

/**
 * El texto extraído de un PDF trae ligaduras («ﬁ»), guiones blandos, palabras
 * cortadas al final de la línea y comillas tipográficas que Hugo no siempre
 * copia igual. Se normalizan los dos lados para no rechazar una cita correcta.
 */
const normalizar = (texto: string) =>
  texto
    .normalize("NFKC")
    .replace(/\u00AD/gu, "")
    .replace(/(\p{Ll})-\s+(\p{Ll})/gu, "$1$2")
    .replace(/[“”«»„]/gu, '"')
    .replace(/[‘’‚]/gu, "'")
    .replace(/\s+/gu, " ")
    .trim();

const recorte = (texto: string) => (texto.length > 80 ? `${texto.slice(0, 80)}...` : texto);

/** Solo cuentan los tramos que recibió Hugo en este turno. El cotejo verifica la cita, no su interpretación. */
export function cotejarSoportes(veredicto: Veredicto, citas: Cita[], lecturas: Lectura[]) {
  if (veredicto !== "no_cumple" && !citas.length) {
    return { error: "Lee el soporte con leerDocumentoExpediente y cita el fragmento que respalda el veredicto." };
  }
  const documentos = new Set<string>();
  const referencias: string[] = [];
  for (const { documento, fragmento } of citas) {
    const cita = normalizar(fragmento);
    if (cita.length < 12) return { error: `La cita de "${documento}" es muy corta. Copia una frase del soporte de al menos 12 caracteres.` };
    const leidas = lecturas.filter((l) => l.documento === documento);
    if (!leidas.length) {
      return { error: `"${documento}" no se leyó en este turno. Léelo con leerDocumentoExpediente y usa el nombre exacto que devuelve.` };
    }
    const lectura = leidas.find((l) => normalizar(l.texto).includes(cita));
    if (!lectura) {
      return { error: `La cita «${recorte(cita)}» no está en lo leído de "${documento}". Copia el fragmento tal cual o lee el tramo que lo contiene.` };
    }
    documentos.add(documento);
    const paginas = lectura.paginas ? ` (lectura de pág. ${lectura.paginas})` : "";
    referencias.push(`${documento}${paginas}, «${cita}»`);
  }
  return { documentos: [...documentos], referencias };
}
