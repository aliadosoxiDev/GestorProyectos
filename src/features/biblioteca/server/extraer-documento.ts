import "server-only";
import type { EstadoTexto } from "@/db/schema";
import { estimarTokens } from "@/lib/ai/partes-documento";
import { extraerTexto, huellaArchivo, VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { descargarDocumento } from "@/lib/storage";
import { CATEGORIAS } from "../domain/categorias";
import { guardarClasificacionBiblioteca } from "../data/guardar-clasificacion-biblioteca";
import { guardarTextoBiblioteca } from "../data/guardar-texto-biblioteca";
import { listarProyectosBiblioteca } from "../data/listar-proyectos-biblioteca";
import { marcarExtraccionFallida } from "../data/marcar-extraccion-fallida";
import { obtenerArchivoBiblioteca } from "../data/obtener-archivo-biblioteca";
import { obtenerParaClasificar } from "../data/obtener-para-clasificar";
import { publicarTextoSinClasificar } from "../data/publicar-texto-sin-clasificar";
import { clasificarDocumentoBiblioteca } from "./clasificar-documento";
import { seccionesDe } from "./secciones";

const DESCRIPCION_SIN_LECTURA: Record<Exclude<EstadoTexto, "texto">, string> = {
  sin_texto: "Archivo escaneado o sin texto extraíble.",
  no_legible: "Formato no legible automáticamente por Hugo.",
  danado: "No se pudo abrir el archivo.",
};

/**
 * Extrae y guarda el texto de un archivo subido a la biblioteca, con el mismo
 * extractor del expediente. Si trae texto, lo deja en `estado: null` hasta que
 * el siguiente paso de Inngest lo clasifica con Hugo y lo publica. Un PDF
 * escaneado queda `sin_texto`: la pantalla avisa que Hugo no lo puede leer.
 */
export async function extraerDocumentoBiblioteca(
  id: string,
  { nota, publicarDirecto = false }: { nota?: string; publicarDirecto?: boolean } = {},
) {
  const archivo = await obtenerArchivoBiblioteca(id);
  if (!archivo) return { id, omitido: "El archivo ya no existe" };

  const contenido = await descargarDocumento(archivo.storagePath);
  const { estado, paginas, texto } = await extraerTexto({ nombre: archivo.archivo, mimeType: archivo.mimeType, contenido });
  const conTexto = estado === "texto" && texto !== null;
  await guardarTextoBiblioteca(id, {
    estado: conTexto ? (publicarDirecto ? "texto" : null) : estado,
    versionExtraccion: VERSION_EXTRACCION,
    paginas,
    texto,
    tokens: texto ? estimarTokens(texto) : 0,
    sha256: huellaArchivo(contenido),
    secciones: seccionesDe(archivo.slug, texto),
    ...(estado !== "texto" && !nota && !publicarDirecto ? { descripcion: DESCRIPCION_SIN_LECTURA[estado] } : {}),
  });
  return { id, estado, clasificar: conTexto && !publicarDirecto, paginas, caracteres: texto?.length ?? 0 };
}

/**
 * Segundo paso tras extraer el texto: Hugo lee el documento (y la nota opcional)
 * para asignarle título, descripción, categoría, versión, proyecto y alcance, y lo publica.
 */
export async function ubicarDocumentoBiblioteca(id: string, nota?: string, carpetaElegida = false) {
  const doc = await obtenerParaClasificar(id);
  if (!doc || !doc.texto) return { id, omitido: "Sin texto para clasificar" };

  const clasificacion = await clasificarDocumentoBiblioteca({
    documentoId: id,
    archivo: doc.archivo,
    texto: doc.texto,
    nota: carpetaElegida || doc.proyecto
      ? [doc.proyecto ? `Subido a la carpeta del proyecto ${doc.proyecto}.` : `Subido a la carpeta ${CATEGORIAS[doc.categoria].nombre}.`, nota].filter(Boolean).join(" ")
      : nota,
    proyectosExistentes: await listarProyectosBiblioteca(),
  });
  // Subido dentro de una carpeta: la eligió el equipo, Hugo solo pone título, descripción y alcance.
  // Los subidos a una carpeta de proyecto antes de que existiera carpetaElegida se reconocen por el proyecto.
  const ubicacion = carpetaElegida || doc.proyecto ? { ...clasificacion, categoria: doc.categoria, proyecto: doc.proyecto } : clasificacion;
  await guardarClasificacionBiblioteca(id, ubicacion);
  return { id, titulo: ubicacion.titulo, categoria: ubicacion.categoria };
}

/**
 * Si la función de Inngest agotó reintentos: cuando el texto ya se extrajo,
 * lo publica para que Hugo al menos pueda consultarlo; si falló la extracción,
 * lo marca como dañado para no dejarlo "ubicando" para siempre.
 */
export async function recuperarFalloBiblioteca(id: string, nota?: string) {
  const publicado = await publicarTextoSinClasificar(id, nota || "Documento subido a la biblioteca.");
  if (!publicado) {
    await marcarExtraccionFallida(id, nota || DESCRIPCION_SIN_LECTURA.danado);
  }
}
