import type { CertificadoRedactado } from "@/db/schema";

/**
 * Un certificado sin cuerpo: ni introducción ni numerales con texto o tabla. Pasa cuando el
 * modelo entrega el esquema casi vacío. Se rechaza para que el paso se
 * reintente en vez de dejar en el expediente un Word sin contenido.
 */
export function certificadoSinCuerpo(c: Pick<CertificadoRedactado, "numerales" | "introduccion">): boolean {
  const conTexto = (t: string) => t.trim().length > 40;
  return (
    !c.introduccion.some(conTexto) &&
    !c.numerales.some((n) => n.parrafos.some(conTexto) || (n.tabla?.filas.length ?? 0) > 0 || Boolean(n.tablaDeDatos))
  );
}
