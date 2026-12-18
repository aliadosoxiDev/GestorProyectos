import type { CertificadoRedactado } from "@/db/schema";

/**
 * Un certificado sin cuerpo: ningún numeral con texto o tabla. Pasa cuando el
 * modelo entrega el esquema casi vacío. Se rechaza para que el paso se
 * reintente en vez de dejar en el expediente un Word sin contenido.
 */
export function certificadoSinCuerpo(c: Pick<CertificadoRedactado, "numerales">): boolean {
  return !c.numerales.some((n) => n.parrafos.some((p) => p.trim().length > 40) || (n.tabla?.filas.length ?? 0) > 0);
}
