/** Un archivo del almacén, con lo que da el listado de su carpeta. */
export type ArchivoListado = { ruta: string; creadoEn: number; bytes: number };

/** A dónde sube el navegador un archivo: un `PUT` a `url` con estas cabeceras y el archivo como cuerpo. */
export type SubidaFirmada = { url: string; cabeceras: Record<string, string> };

/**
 * Lo que `src/lib/storage.ts` necesita de un almacén de archivos. Hay dos:
 * Supabase Storage y cualquiera compatible con S3 (Cloudflare R2). Todas
 * lanzan un error si la operación falla.
 */
export type Almacen = {
  firmarSubida(ruta: string, mimeType: string): Promise<SubidaFirmada>;
  /** URL temporal para leer un archivo. Falla si no existe. Con `nombre` se descarga con ese nombre. */
  firmarLectura(ruta: string, segundos: number, nombre?: string): Promise<string>;
  descargar(ruta: string): Promise<Uint8Array>;
  /** Sube o reemplaza. */
  subir(ruta: string, contenido: Uint8Array, mimeType: string): Promise<void>;
  mover(origen: string, destino: string): Promise<void>;
  /** Lo que hay directamente en una carpeta, sin entrar en las subcarpetas. */
  listar(carpeta: string): Promise<{ archivos: ArchivoListado[]; subcarpetas: string[] }>;
  eliminar(rutas: string[]): Promise<void>;
};
