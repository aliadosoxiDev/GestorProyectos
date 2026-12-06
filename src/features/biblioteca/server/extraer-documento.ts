import "server-only";
import { estimarTokens } from "@/lib/ai/partes-documento";
import { extraerTexto, huellaArchivo, VERSION_EXTRACCION } from "@/lib/ai/extraer-texto";
import { descargarDocumento } from "@/lib/storage";
import { guardarTextoBiblioteca } from "../data/guardar-texto-biblioteca";
import { obtenerArchivoBiblioteca } from "../data/obtener-archivo-biblioteca";

/**
 * Extrae y guarda el texto de un archivo subido a la biblioteca, con el mismo
 * extractor del expediente. Hasta que termina, el archivo se ve en la
 * biblioteca pero no entra al índice de Hugo. Un PDF escaneado queda
 * `sin_texto`: la pantalla avisa que Hugo no lo puede leer.
 */
export async function extraerDocumentoBiblioteca(id: string) {
  const archivo = await obtenerArchivoBiblioteca(id);
  if (!archivo) return { id, omitido: "El archivo ya no existe" };

  const contenido = await descargarDocumento(archivo.storagePath);
  const { estado, paginas, texto } = await extraerTexto({ nombre: archivo.archivo, mimeType: archivo.mimeType, contenido });
  await guardarTextoBiblioteca(id, {
    estado,
    versionExtraccion: VERSION_EXTRACCION,
    paginas,
    texto,
    tokens: texto ? estimarTokens(texto) : 0,
    sha256: huellaArchivo(contenido),
  });
  return { id, estado, paginas, caracteres: texto?.length ?? 0 };
}
