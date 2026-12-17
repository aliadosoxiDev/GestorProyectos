import type { BloqueDocumento, DocumentoTecnico, ObservacionFormulacion } from "@/db/schema";

/** Lo que el formulador escribe cuando la tabla la armó él. */
const ELABORACION_PROPIA = "elaboracion propia";

/** Minúsculas, sin tildes, sin extensión de archivo y con la puntuación como espacios, para comparar nombres. */
export function normalizarFuente(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\.(pdf|docx?|xlsx?|csv|txt|json|pptx?|jpe?g|png)\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Nombres tan cortos que aparecerían dentro de cualquier fuente (p. ej. "MGA"). */
const MINIMO = 4;

/**
 * Las tablas cuya fuente no nombra nada que el formulador tuviera a la vista:
 * un documento del expediente, una fuente de la idea, la biblioteca o
 * "Elaboración propia". El validador también revisa fuentes, pero esto no
 * cuesta una llamada y no se le pasa ninguna tabla.
 *
 * Es permisivo a propósito: basta con que la fuente nombre una conocida
 * (una tabla puede citar varios documentos). Lo que atrapa es la fuente
 * inventada o genérica ("Secretaría de Educación", "DANE").
 */
export function revisarFuentes(documento: DocumentoTecnico, conocidas: readonly string[]): ObservacionFormulacion[] {
  const validas = [ELABORACION_PROPIA, ...conocidas.map(normalizarFuente).filter((c) => c.length >= MINIMO)];
  const observaciones = new Map<string, ObservacionFormulacion>();

  const revisar = (capitulo: string, bloques: BloqueDocumento[]) => {
    for (const b of bloques) {
      if (b.tipo !== "tabla") continue;
      const fuente = ` ${normalizarFuente(b.fuente)} `;
      if (validas.some((v) => fuente.includes(` ${v} `))) continue;
      const clave = `${capitulo}|${b.fuente}`;
      if (observaciones.has(clave)) continue;
      observaciones.set(clave, {
        capitulo,
        severidad: "media",
        // Sin fuente el PDF diría "Elaboración propia" (ver `tabla` en documento-latex.ts), y los datos pueden salir de un documento.
        detalle: b.fuente.trim()
          ? `La tabla "${b.titulo}" cita como fuente "${b.fuente}", que no es un documento del expediente, una fuente de la idea ni "Elaboración propia".`
          : `La tabla "${b.titulo}" no dice de dónde salen sus datos.`,
        sugerencia:
          'Cita el nombre exacto del documento del expediente o la URL de la idea de donde salen los datos, o "Elaboración propia" si la armaste tú. Si un dato no tiene fuente, déjalo por confirmar.',
      });
    }
  };

  for (const c of documento.capitulos) {
    revisar(c.id, c.bloques);
    for (const a of c.apartados) revisar(c.id, a.bloques);
  }
  return [...observaciones.values()];
}
