import "server-only";

/** Una imagen para un Word o un PDF, con su tamaño en píxeles para no deformarla. */
export type ImagenDocumento = { nombre: string; bytes: Uint8Array; extension: "png" | "jpeg"; ancho: number; alto: number };

/** Un logo es una imagen más: el nombre se conserva por los certificados. */
export type LogoDocx = ImagenDocumento;

/** Nombre sin tildes, mayúsculas ni espacios repetidos, para comparar nombres de archivo. */
export function claveNombre(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const sinExtension = (nombre: string) => claveNombre(nombre).replace(/\.[a-z0-9]+$/, "");

/** Ancho y alto de un PNG o un JPEG leídos de su cabecera. Null si no es ninguno de los dos. */
export function dimensionesImagen(bytes: Uint8Array): { extension: "png" | "jpeg"; ancho: number; alto: number } | null {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // PNG: la firma de 8 bytes y luego el bloque IHDR con ancho y alto.
  if (bytes.length >= 24 && vista.getUint32(0) === 0x89504e47 && vista.getUint32(4) === 0x0d0a1a0a) {
    return { extension: "png", ancho: vista.getUint32(16), alto: vista.getUint32(20) };
  }
  // JPEG: se recorren los segmentos hasta el que trae las dimensiones (SOF0 a SOF15, menos DHT, JPG y DAC).
  if (bytes.length >= 4 && vista.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marca = bytes[i + 1];
      const largo = vista.getUint16(i + 2);
      if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
        return { extension: "jpeg", alto: vista.getUint16(i + 5), ancho: vista.getUint16(i + 7) };
      }
      i += 2 + largo;
    }
  }
  return null;
}

const IMAGEN = /^image\/(png|jpeg)$/;

/** Si el documento es una imagen que cabe en un Word o un PDF (PNG o JPEG). */
export const esImagenDocumento = (d: { mimeType: string }) => IMAGEN.test(d.mimeType);

const ES_LOGO_INSTITUCIONAL = (nombre: string) => {
  const clave = claveNombre(nombre);
  return clave.includes("aliados") || /\bsmp\b/.test(clave) || clave.includes("prorisaralda") || clave.includes("sociedad de mejoras");
};

/**
 * Los logos de otros socios o contribuyentes que el equipo subió al
 * expediente: imágenes PNG o JPEG cuyo nombre empieza por «Logo». Los de
 * Aliados Oxi y la Sociedad de Mejoras de Pereira van siempre con la app, así
 * que se saltan si también los subieron. A lo sumo dos, por nombre.
 */
export function logosDelExpediente<D extends { nombre: string; mimeType: string }>(documentos: readonly D[]): D[] {
  return documentos
    .filter((d) => esImagenDocumento(d) && claveNombre(d.nombre).startsWith("logo") && !ES_LOGO_INSTITUCIONAL(d.nombre))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
    .slice(0, 2);
}

/**
 * La imagen del expediente que se llama así. Acepta el nombre sin extensión,
 * sin tildes ni mayúsculas, y un trozo del nombre si solo una imagen lo
 * contiene. Null si no hay ninguna o el trozo es ambiguo.
 */
export function buscarImagen<D extends { nombre: string; mimeType: string }>(documentos: readonly D[], nombre: string): D | null {
  const imagenes = documentos.filter(esImagenDocumento);
  const buscada = sinExtension(nombre);
  if (!buscada) return null;
  const exacta = imagenes.find((d) => claveNombre(d.nombre) === claveNombre(nombre)) ?? imagenes.find((d) => sinExtension(d.nombre) === buscada);
  if (exacta) return exacta;
  const parciales = imagenes.filter((d) => sinExtension(d.nombre).includes(buscada));
  return parciales.length === 1 ? parciales[0] : null;
}
