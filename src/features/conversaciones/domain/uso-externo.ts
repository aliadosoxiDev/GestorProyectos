/**
 * Lo que no puede salir en un documento que ve alguien de afuera (la entidad,
 * el ministerio, el contribuyente). Con la regla solo en las instrucciones,
 * DeepSeek puso en un informe para la secretaría un comentario interno sobre
 * la gerencia y los botones de la aplicación.
 */
const INTERNO: readonly { patron: RegExp; que: string }[] = [
  // Hugo como nombre de una persona o un colegio (Hugo Pérez, Víctor Hugo) sí puede ir.
  { patron: /(?<!\p{Lu}\p{L}+\s)\bHugo\b(?!\s+\p{Lu}\p{L}+)/u, que: "nombra a Hugo" },
  { patron: /\b(?:comentario|uso|nota|manejo|observaci[oó]n)\s+(?:es\s+)?intern[oa]s?\b/iu, que: "trae un comentario interno" },
  { patron: /\bbot[oó]n(?:es)?\s+(?:de\s+)?(?:aprobar|aprobaci[oó]n|idear|confirmar|declarar|declaraci[oó]n)/iu, que: "nombra botones de la aplicación" },
  { patron: /\b(?:chat|hilo)\s+(?:de\s+)?(?:estructuraci[oó]n|formulaci[oó]n|ideaci[oó]n|del\s+proyecto)/iu, que: "nombra el chat de la aplicación" },
  { patron: /\bgerencia\b[^.\n]{0,60}\bfortalec\p{L}*|\bfortalec\p{L}*[^.\n]{0,40}\bgerencia\b/iu, que: "habla de fortalecer la gerencia" },
  { patron: /\bcargad[oa]s?\s+por\s+error\b/iu, que: "cuenta un error de archivo del equipo" },
];

/** Los pasajes de un documento que no pueden salir de la oficina, con el motivo. */
export function pasajesInternos(textos: readonly string[]): { que: string; pasaje: string }[] {
  return textos.flatMap((texto) =>
    INTERNO.flatMap(({ patron, que }) => {
      const m = patron.exec(texto);
      if (!m) return [];
      const inicio = Math.max(0, m.index - 40);
      return [{ que, pasaje: texto.slice(inicio, m.index + m[0].length + 40).trim() }];
    }),
  );
}
