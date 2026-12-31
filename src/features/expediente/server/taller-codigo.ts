import "server-only";
import { nombreVisible, rutaArchivo, rutaFuente, type ArchivoHugo } from "@/features/conversaciones/documentos";
import type { CodigoGuardado } from "@/features/conversaciones/server/generar-documento";
import { hojasConColor } from "@/lib/documentos/hojas-con-color";
import { descargarDocumento, subirArchivo } from "@/lib/storage";
import { corridosConCodigo } from "../domain/cambio-de-cronograma";
import type { FechaDeActividad } from "../domain/lectura-de-cronograma";
import { revisarLibro, type RevisionDeLibro } from "../domain/revision-de-libro";
import { documentoPorNombre, expedienteBuscable, type DocumentoConMetadatos } from "./leer-documento-expediente";
import { HOJA_DE_CALCULO } from "./lector-libros";

/** Hasta qué peso se abre un libro para decir cómo se leen sus hojas: uno más grande demora el turno. */
export const MAX_BYTES_VISTA = 3 * 1024 * 1024;

/** Veces por turno que se devuelve un Excel con problemas. Después se entrega con el aviso: el equipo no se queda sin archivo ni se entera tarde. */
const MAX_DEVOLUCIONES = 2;

/** Los archivos que el corredor deja salir (services/codigo/corredor.py). */
const MIME: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  png: "image/png",
};

const sinExtension = (nombre: string) => nombre.trim().toLowerCase().replace(/\.[a-z]+$/, "");

const nombreSalida = (nombre: string) =>
  nombre
    .replace(/\.[a-z]+$/i, "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-+|-+$/g, "") || "resultado";

type Revision = RevisionDeLibro & {
  /** Las hojas de un cronograma que cambiarCronograma sabe correr y se movieron con código. */
  corridos: string[];
};

const SIN_NOVEDAD: Revision = { problemas: [], porDeclarar: [], cambios: [], corridos: [] };

export type Archivo = { nombre: string; bytes: Uint8Array };

/** Compara los Excel que dejó el script con los libros que leyó. Si uno no se puede leer aquí, se entrega sin revisar. */
function revisarExcel(generados: readonly Archivo[], leidos: readonly Archivo[], fechas: readonly FechaDeActividad[]): Revision {
  const libros = (archivos: readonly Archivo[]) => archivos.filter((a) => HOJA_DE_CALCULO.test(a.nombre) && a.bytes.length <= MAX_BYTES_VISTA);
  const nuevos = libros(generados);
  if (!nuevos.length) return SIN_NOVEDAD;
  try {
    const originales = libros(leidos).map((a) => hojasConColor(a.bytes));
    const revisiones = nuevos.map((a) => {
      const hojas = hojasConColor(a.bytes);
      return { ...revisarLibro(hojas, originales, fechas), corridos: corridosConCodigo(hojas, originales) };
    });
    return { corridos: revisiones.flatMap((r) => r.corridos), problemas: revisiones.flatMap((r) => r.problemas), porDeclarar: revisiones.flatMap((r) => r.porDeclarar), cambios: revisiones.flatMap((r) => r.cambios) };
  } catch (error) {
    console.error("ejecutarCodigo: no se pudo revisar el Excel", error);
    return SIN_NOVEDAD;
  }
}

export type Opciones = {
  proyectoId: string;
  documentos: readonly DocumentoConMetadatos[];
  /**
   * Sin él, los archivos que deje el código no se guardan: solo cuenta lo que
   * imprime. `revision` es lo que el equipo debe mirar: va bajo la respuesta.
   */
  agregarDescargas?: (archivos: readonly ArchivoHugo[], revision?: readonly string[]) => void;
  /**
   * Recibe cómo entregar, con su aviso, el último Excel que se devolvió para
   * corregir. Sirve si el turno se queda sin tiempo antes de la corrección. Es
   * null cuando ya se entregó uno.
   */
  alDevolver?: (entregar: (() => Promise<void>) | null) => void;
};

/**
 * Lo que comparten las herramientas que corren código en un turno: los
 * originales, que se descargan una vez, y la revisión y entrega de los
 * archivos, con las devoluciones contadas entre todas.
 */
export function tallerDeCodigo({ proyectoId, documentos, agregarDescargas, alDevolver }: Opciones) {
  let devoluciones = 0;
  let entregado = false;
  /**
   * Los libros que Hugo leyó con leerCronograma, por documento: «leído» si
   * cambiarCronograma los puede correr, «entregado» si ya salió corrido y «con
   * código» si no pudo. Con «avisado» ya se le dijo y puede abrirlo.
   */
  const cronogramas = new Map<string, "leido" | "entregado" | "avisado" | "con codigo">();
  /** Los archivos que ya salieron en este turno, sin extensión. */
  const salieron = new Set<string>();
  /** Guarda los archivos con su script y los deja como descargas del turno. */
  const entregar = async (archivos: readonly Archivo[], { codigo, archivosUsados }: CodigoGuardado, porRevisar: readonly string[]) => {
    const generados = await Promise.all(
      (agregarDescargas ? archivos.filter((a) => a.nombre.split(".").at(-1)!.toLowerCase() in MIME) : []).map(async ({ nombre, bytes }) => {
        const extension = nombre.split(".").at(-1)!.toLowerCase();
        const archivo: ArchivoHugo = { carpeta: proyectoId, archivo: `${crypto.randomUUID()}-${nombreSalida(nombre)}.${extension}` };
        await subirArchivo(rutaArchivo(archivo), bytes, MIME[extension]);
        // Sin el script el archivo se entrega igual: solo costaría más cambiarlo después.
        const fuente = new TextEncoder().encode(JSON.stringify({ codigo, archivosUsados } satisfies CodigoGuardado));
        await subirArchivo(rutaFuente(archivo), fuente, "application/json").catch((err: unknown) => console.error("No se guardó el script del archivo", err));
        return { nombre: nombreVisible(archivo.archivo), archivo };
      }),
    );
    agregarDescargas?.(generados.map((g) => g.archivo), porRevisar);
    for (const g of generados) salieron.add(sinExtension(g.nombre));
    if (generados.some((g) => g.nombre.endsWith(".xlsx"))) {
      entregado = true;
      alDevolver?.(null);
    }
    return generados;
  };
  const descargados = new Map<string, Promise<Uint8Array>>();
  const original = (ruta: string) => {
    const previo = descargados.get(ruta);
    if (previo) return previo;
    const nuevo = descargarDocumento(ruta);
    descargados.set(ruta, nuevo);
    // Una descarga que falla no se guarda: el siguiente intento la repite.
    nuevo.catch(() => descargados.delete(ruta));
    return nuevo;
  };

  /** El documento por su nombre, o el error que lee Hugo. */
  const buscar = (nombre: string): { doc: DocumentoConMetadatos } | { error: string; candidatos?: string[] } => {
    // No está en el expediente, y buscarlo por otros lados le gastaba el turno.
    const esDelExpediente = documentos.some((d) => sinExtension(d.nombre) === sinExtension(nombre));
    if (!esDelExpediente && salieron.has(sinExtension(nombre))) return { error: `"${nombre}" ya se le entregó al equipo en este turno y la aplicación lo revisó. No hace falta abrirlo: contesta.` };
    const encontrado = documentoPorNombre(documentos, nombre);
    if (!("candidatos" in encontrado)) return { doc: encontrado.doc };
    return encontrado.candidatos.length
      ? { error: `"${nombre}" coincide con varios documentos. Usa el nombre exacto.`, candidatos: encontrado.candidatos }
      : { error: `Ningún documento del expediente se llama "${nombre}". Usa un nombre del inventario.` };
  };

  /**
   * Revisa lo que dejó un script y lo entrega, o devuelve los problemas para
   * corregirlo. Lo devuelto se guarda por si se acaba el tiempo. `aMano` si el
   * script lo escribió Hugo: un cronograma corrido así se devuelve para
   * cambiarCronograma, que calcula las fechas y avisa cuáles ya pasaron.
   * `avisos` es lo que el equipo debe mirar y no sale de comparar los libros.
   */
  const entregarRevisado = async (archivos: readonly Archivo[], script: CodigoGuardado, leidos: readonly Archivo[], fechas: readonly FechaDeActividad[], { aMano = false, avisos = [] }: { aMano?: boolean; avisos?: readonly string[] } = {}) => {
    const revision = agregarDescargas ? revisarExcel(archivos, leidos, fechas) : SIN_NOVEDAD;
    const corridos = aMano ? revision.corridos : [];
    const cambios = corridos.length ? [`Las fechas de «${corridos.join("», «")}» se movieron con código y no con la herramienta de cronogramas. Revisa cada barra.`, ...revision.cambios] : [...avisos, ...revision.cambios];
    const problemas = [...revision.problemas, ...revision.porDeclarar];
    if (corridos.length && devoluciones < MAX_DEVOLUCIONES) {
      devoluciones++;
      if (!entregado) alDevolver?.(async () => void (await entregar(archivos, script, [...revision.problemas, ...cambios])));
      return { problemas: corridos, corridos };
    }
    if (problemas.length && devoluciones < MAX_DEVOLUCIONES) {
      devoluciones++;
      // Lo que solo le sirve a Hugo, el equipo lo lee como lo que es: algo que nadie comprobó.
      const sinComprobar = revision.porDeclarar.length ? ["No alcancé a comprobar las fechas de las barras."] : [];
      if (!entregado) alDevolver?.(async () => void (await entregar(archivos, script, [...revision.problemas, ...cambios, ...sinComprobar])));
      return { problemas };
    }
    const porRevisar = [...revision.problemas, ...cambios];
    return { porRevisar, generados: await entregar(archivos, script, porRevisar) };
  };

  return { documentos, expediente: expedienteBuscable(documentos), entregaArchivos: Boolean(agregarDescargas), original, buscar, cronogramas, entregarRevisado };
}

export type Taller = ReturnType<typeof tallerDeCodigo>;

/** Lo que acompaña a un Excel entregado con algo por mirar. */
export const conPorRevisar = (porRevisar: readonly string[]) =>
  porRevisar.length ? { porRevisar, avisoRevision: "La aplicación le muestra esta lista al equipo bajo tu respuesta. No digas lo contrario, como que las duraciones quedaron iguales, y explica en una frase por qué cambió lo que cambió." } : {};
