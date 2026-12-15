import type { Veredicto } from "@/db/schema";

type Cita = { documento: string; fragmento: string };
export type Lectura = { documento: string; texto: string; paginas: string | null };

const normalizar = (texto: string) => texto.normalize("NFC").replace(/\s+/gu, " ").trim();

/** Solo cuentan los tramos que recibió Hugo en este turno. El cotejo verifica la cita, no su interpretación. */
export function cotejarSoportes(veredicto: Veredicto, citas: Cita[], lecturas: Lectura[]) {
  if (veredicto !== "no_cumple" && !citas.length) {
    return { error: "Lee el soporte con leerDocumentoExpediente y cita el fragmento que respalda el veredicto." };
  }
  const documentos = new Set<string>();
  const referencias: string[] = [];
  for (const { documento, fragmento } of citas) {
    const cita = normalizar(fragmento);
    if (cita.length < 12) return { error: "Copia una frase del soporte de al menos 12 caracteres." };
    const lectura = lecturas.find((l) => l.documento === documento && normalizar(l.texto).includes(cita));
    if (!lectura) return { error: "La cita no coincide con lo leído en este turno. Lee el documento y copia el nombre y el fragmento exactos." };
    documentos.add(documento);
    const paginas = lectura.paginas ? ` (lectura de pág. ${lectura.paginas})` : "";
    referencias.push(`${documento}${paginas}, «${cita}»`);
  }
  return { documentos: [...documentos], referencias };
}
