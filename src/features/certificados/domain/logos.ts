import { claveEncabezado } from "./anexo";

/** Un logo para el encabezado del Word, con su tamaño en píxeles para no deformarlo. */
export type LogoDocx = { nombre: string; bytes: Uint8Array; extension: "png" | "jpeg"; ancho: number; alto: number };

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

/**
 * Los logos de los socios del estructurador que el equipo subió al
 * expediente: imágenes PNG o JPEG cuyo nombre empieza por «Logo». El de
 * Aliados va siempre y viene con la app, así que se salta si también lo
 * subieron. A lo sumo dos, por nombre.
 */
export function logosDelExpediente<D extends { nombre: string; mimeType: string }>(documentos: readonly D[]): D[] {
  return documentos
    .filter((d) => IMAGEN.test(d.mimeType) && claveEncabezado(d.nombre).startsWith("logo") && !claveEncabezado(d.nombre).includes("aliados"))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
    .slice(0, 2);
}
