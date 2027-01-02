/** Desde qué peso se reduce. Los proveedores rechazan imágenes de más de 5 MB. */
const MAX_BYTES = 3.5 * 1024 * 1024;
/** Lado más largo de la imagen reducida: deja leer el texto de una foto de una hoja. */
const LADO_MAXIMO = 2576;

/**
 * Una foto del celular pesa más de lo que Hugo puede ver de una vez: se reduce
 * antes de subirla. Lo que no es una imagen pesada, o no se puede abrir, sale igual.
 */
export async function reducirImagen(archivo: File): Promise<File> {
  if (!archivo.type.startsWith("image/") || archivo.size <= MAX_BYTES) return archivo;
  try {
    const imagen = await createImageBitmap(archivo);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(imagen.width * escala);
    lienzo.height = Math.round(imagen.height * escala);
    const ctx = lienzo.getContext("2d");
    if (!ctx) return archivo;
    // Un PNG transparente queda negro en JPEG sin este fondo.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    imagen.close();
    const reducida = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/jpeg", 0.88));
    if (!reducida || reducida.size >= archivo.size) return archivo;
    return new File([reducida], `${archivo.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  } catch {
    return archivo;
  }
}
