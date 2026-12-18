"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { inngest } from "@/inngest/client";
import { bibliotecaArtSincronizacion, documentoBibliotecaRegistrado } from "@/inngest/events";
import { estadoVisible } from "@/features/referencia/server/indice";
import { documentoDeReferencia, INDICE } from "@/features/referencia/server/referencia";
import { requireUser, type Usuario } from "@/lib/auth";
import { crearUrlDeSubida, eliminarArchivos, esRutaExterna, PREFIJO_BIBLIOTECA, rutaBiblioteca } from "@/lib/storage";
import { actualizarDocumentoBiblioteca as guardarMetadatos } from "./data/actualizar-documento-biblioteca";
import { actualizarSincronizacionBiblioteca } from "./data/actualizar-sincronizacion-biblioteca";
import { buscarPorHuella } from "./data/buscar-por-huella";
import { crearCarpetaBiblioteca as guardarCarpeta } from "./data/crear-carpeta-biblioteca";
import { crearDocumentoBiblioteca } from "./data/crear-documento-biblioteca";
import { eliminarDocumentoBiblioteca as borrarDocumento } from "./data/eliminar-documento-biblioteca";
import { marcarExtraccionFallida } from "./data/marcar-extraccion-fallida";
import { slugsOcupados } from "./data/slugs-ocupados";
import { CONFIG_FUENTES_ART, FUENTES_ART, type FuenteArt } from "./domain/anexos-art";
import {
  carpetaProyectoSchema,
  destinoSubidaSchema,
  metadatosBibliotecaSchema,
  notaBibliotecaSchema,
  prepararBibliotecaSchema,
  registrarBibliotecaSchema,
  tituloDeArchivo,
  type ErroresBiblioteca,
} from "./schemas";
import { slugDe, slugLibre } from "./slug";

/**
 * Lo que se sube a la biblioteca lo lee Hugo en todas las conversaciones:
 * solo lo administran quienes tienen `admin` (ver `accesoDeCorreo`), como el catálogo de
 * requisitos. Cada acción valida sesión, permiso y entrada.
 */

function exigirAdmin(usuario: Usuario) {
  if (!usuario.admin) throw new Error("Solo un administrador puede cambiar la biblioteca");
}

const slugSchema = z.string().trim().min(1).max(80);

export type DuplicadoBiblioteca = { id: string; titulo: string };
export type ResultadoBiblioteca = { slug: string } | { errores: ErroresBiblioteca };
export type ResultadoPreparacion =
  | { duplicado: DuplicadoBiblioteca }
  | { bucket: string; storagePath: string; token: string };
export type ResultadoRegistro = { slug: string } | { duplicado: DuplicadoBiblioteca };

async function buscarDuplicado(sha256: string | undefined): Promise<DuplicadoBiblioteca | null> {
  if (!sha256) return null;
  const delRepo = documentoDeReferencia(sha256);
  if (delRepo) return { id: delRepo.id, titulo: delRepo.titulo };
  // Un archivo dañado (o que Inngest nunca procesó) pide subirlo otra vez: no cuenta como duplicado.
  const subido = (await buscarPorHuella(sha256)).find((d) => estadoVisible(d) !== "danado");
  return subido ? { id: subido.slug, titulo: subido.titulo } : null;
}

/**
 * URL firmada para que el navegador suba el original directo a Storage (las
 * Server Actions limitan el cuerpo). Si el archivo ya existe en la biblioteca
 * (mismo SHA-256), avisa antes de subirlo.
 */
export async function prepararSubidaBiblioteca(
  input: z.input<typeof prepararBibliotecaSchema>,
): Promise<ResultadoPreparacion> {
  exigirAdmin(await requireUser());
  const datos = prepararBibliotecaSchema.parse(input);
  const duplicado = await buscarDuplicado(datos.sha256);
  if (duplicado) return { duplicado };
  return crearUrlDeSubida(rutaBiblioteca(datos.nombre));
}

/**
 * Registra el archivo ya subido y pide extraer su texto para que Hugo lo
 * ubique. Con `destino` (se subió dentro de una carpeta), queda en esa carpeta
 * y Hugo solo le pone título, descripción y alcance.
 */
export async function registrarDocumentoBiblioteca(
  archivo: z.input<typeof registrarBibliotecaSchema>,
  nota?: string,
  destino?: z.input<typeof destinoSubidaSchema>,
): Promise<ResultadoRegistro> {
  const usuario = await requireUser();
  exigirAdmin(usuario);
  const datosArchivo = registrarBibliotecaSchema.parse(archivo);
  if (!datosArchivo.storagePath.startsWith(PREFIJO_BIBLIOTECA)) throw new Error("Ruta de archivo inválida");
  const duplicado = await buscarDuplicado(datosArchivo.sha256);
  if (duplicado) {
    await eliminarArchivos([datosArchivo.storagePath]).catch((err: unknown) =>
      console.error("registrarDocumentoBiblioteca: no se pudo limpiar el duplicado en Storage:", err),
    );
    return { duplicado };
  }
  const notaLimpia = notaBibliotecaSchema.parse(nota);
  const carpeta = destino ? destinoSubidaSchema.parse(destino) : null;
  const tituloInicial = tituloDeArchivo(datosArchivo.nombre);

  // Los ids del repositorio también cuentan: Hugo no puede ver dos documentos con el mismo id.
  const base = slugDe(tituloInicial);
  // Si dos archivos con el mismo título se registran a la vez, el segundo encuentra el slug tomado y elige otro.
  let creado: { id: string; slug: string } | null = null;
  for (let intento = 0; !creado && intento < 3; intento++) {
    creado = await crearDocumentoBiblioteca({
      titulo: tituloInicial,
      descripcion: notaLimpia ?? "Hugo está leyendo el archivo para ubicarlo en la biblioteca.",
      categoria: carpeta?.categoria ?? "conceptos",
      proyecto: carpeta?.nombre ?? null,
      version: null,
      modalidades: null,
      opciones: null,
      fases: null,
      ubicacionPendiente: true,
      slug: slugLibre(base, [...INDICE.documentos.map((d) => d.id), ...(await slugsOcupados(base))]),
      archivo: datosArchivo.nombre,
      storagePath: datosArchivo.storagePath,
      mimeType: datosArchivo.mimeType,
      tamanoBytes: datosArchivo.tamanoBytes,
      sha256: datosArchivo.sha256 ?? null,
      subidoPor: usuario.id,
    });
  }
  if (!creado) throw new Error("No se pudo elegir un id libre para el documento");
  const { id, slug } = creado;
  // Si el evento no sale, el archivo queda marcado como no leído y la pantalla pide subirlo otra vez.
  await inngest
    .send(documentoBibliotecaRegistrado.create({
      documentoId: id,
      ...(notaLimpia ? { nota: notaLimpia } : {}),
      ...(carpeta ? { carpetaElegida: true } : {}),
    }))
    .catch(async (err: unknown) => {
      console.error("registrarDocumentoBiblioteca: no se pudo pedir la extracción del texto:", err);
      await marcarExtraccionFallida(id, notaLimpia ?? "No se pudo procesar el archivo.");
    });
  refresh();
  return { slug };
}

export async function actualizarDocumentoBiblioteca(
  slugDocumento: string,
  metadatos: z.input<typeof metadatosBibliotecaSchema>,
): Promise<ResultadoBiblioteca> {
  exigirAdmin(await requireUser());
  const slug = slugSchema.parse(slugDocumento);
  const parsed = metadatosBibliotecaSchema.safeParse(metadatos);
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  if (!(await guardarMetadatos(slug, parsed.data))) throw new Error("Documento no encontrado o todavía en lectura");
  refresh();
  return { slug };
}

/**
 * Retira un archivo subido desde la app: Hugo deja de verlo en la siguiente
 * pregunta. Los del repositorio no se retiran desde aquí. Si Storage falla,
 * el original queda huérfano, pero ya nadie lo lee.
 */
export async function eliminarDocumentoBiblioteca(slugDocumento: string) {
  exigirAdmin(await requireUser());
  const slug = slugSchema.parse(slugDocumento);
  const storagePath = await borrarDocumento(slug);
  if (!storagePath) throw new Error("Documento no encontrado");
  if (!esRutaExterna(storagePath)) {
    await eliminarArchivos([storagePath]).catch((err: unknown) =>
      console.error("eliminarDocumentoBiblioteca: no se pudo borrar el original de Storage:", err),
    );
  }
}

export type ResultadoCarpeta = { nombre: string } | { error: string };

/** Crea a mano una carpeta de proyecto, para subir sus archivos dentro de ella. */
export async function crearCarpetaBiblioteca(datos: z.input<typeof carpetaProyectoSchema>): Promise<ResultadoCarpeta> {
  const usuario = await requireUser();
  exigirAdmin(usuario);
  const parsed = carpetaProyectoSchema.safeParse(datos);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await guardarCarpeta({ ...parsed.data, creadoPor: usuario.id });
  refresh();
  return { nombre: parsed.data.nombre };
}

const fuenteArtSchema = z.enum(FUENTES_ART).optional();

/** Dispara manualmente la validación y sincronización de los anexos de la ART (todas las modalidades o una). */
export async function sincronizarBibliotecaArt(fuente?: FuenteArt): Promise<{ ok: true } | { error: string }> {
  exigirAdmin(await requireUser());
  const elegida = fuenteArtSchema.parse(fuente);
  const fuentes: readonly FuenteArt[] = elegida ? [elegida] : FUENTES_ART;

  await Promise.all(
    fuentes.map((f) =>
      actualizarSincronizacionBiblioteca({
        fuente: f,
        urlPagina: CONFIG_FUENTES_ART[f].urlPagina,
        estado: "en_curso",
        error: null,
      }),
    ),
  );
  try {
    await inngest.send(fuentes.map((f) => bibliotecaArtSincronizacion.create({ fuente: f })));
  } catch (err: unknown) {
    const mensaje = err instanceof Error ? err.message : "No se pudo iniciar la sincronización";
    await Promise.all(
      fuentes.map((f) =>
        actualizarSincronizacionBiblioteca({
          fuente: f,
          urlPagina: CONFIG_FUENTES_ART[f].urlPagina,
          estado: "error",
          error: mensaje,
        }),
      ),
    );
    return { error: "No se pudo iniciar la sincronización con la ART. Inténtalo de nuevo." };
  }
  refresh();
  return { ok: true };
}
