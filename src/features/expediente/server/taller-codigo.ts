import "server-only";
import { nombreVisible, rutaArchivo, rutaFuente, type ArchivoHugo } from "@/features/conversaciones/documentos";
import type { CodigoGuardado } from "@/features/conversaciones/server/generar-documento";
import type { RevisionDelCorredor } from "@/lib/codigo/ejecutor";
import { hojasConColor, type HojaConColor } from "@/lib/documentos/hojas-con-color";
import { nombreDescargable } from "@/lib/nombre-archivo-hugo";
import { descargarDocumento, subirArchivo } from "@/lib/storage";
import { corridosConCodigo } from "../domain/cambio-de-cronograma";
import type { FechaDeActividad } from "../domain/lectura-de-cronograma";
import { revisarLibro, type RevisionDeLibro } from "../domain/revision-de-libro";
import { problemasExternoLibro } from "../domain/uso-externo-libro";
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

export const nombreSalida = (nombre: string) => nombreDescargable(nombre.replace(/\.[a-z]+$/i, "")) || "resultado";

/** Con qué nombre se descarga: dos que coinciden son el mismo archivo para el equipo. */
const claveSalida = (nombre: string) => `${nombreSalida(nombre)}${nombre.slice(nombre.lastIndexOf(".")).toLowerCase()}`;

export type Archivo = { nombre: string; bytes: Uint8Array };

/**
 * Un archivo que ya se hizo en el turno, entregado o devuelto: queda en salida/ si otro script lo abre. Con qué script se
 * hizo, de qué documentos salió y los nombres con los que Hugo lo busca.
 */
export type Previo = {
  nombres: readonly string[];
  bytes: Uint8Array;
  codigo: string;
  docs: readonly DocumentoConMetadatos[];
  /** Lo que Hugo declaró al hacerlo. Si corrige y no lo repite, se sigue revisando igual. */
  para?: "externo" | "interno";
  fechas?: readonly FechaDeActividad[];
};

/** Peso de los archivos del turno que se recuerdan. Al pasarse, se olvidan los más viejos. */
const MAX_BYTES_PREVIOS = 40 * 1024 * 1024;

type Revision = RevisionDeLibro & {
  archivo: string;
  /** Fórmulas que dan error y en el original no: ese archivo no sale nunca. */
  graves: string[];
  /** Las hojas de un cronograma que cambiarCronograma sabe correr y se movieron con código. */
  corridos: string[];
};

/** Las hojas de un libro, o por qué no se pueden leer aquí. */
function abrirLibro({ bytes }: Archivo): { hojas: HojaConColor[] } | { motivo: string } {
  if (bytes.length > MAX_BYTES_VISTA) return { motivo: `pesa más de ${MAX_BYTES_VISTA / 1024 / 1024} MB` };
  try {
    return { hojas: hojasConColor(bytes) };
  } catch (error) {
    console.error("ejecutarCodigo: no se pudo revisar el Excel", error);
    return { motivo: "no se pudo leer" };
  }
}

/**
 * Cada Excel que dejó el script, con lo que encontró el corredor en sus fórmulas y lo que sale de comparar aquí
 * sus hojas y sus barras con los libros que leyó. Lo que no se pudo revisar queda dicho en `cambios`.
 */
function revisarExcel(
  generados: readonly Archivo[],
  leidos: readonly Archivo[],
  fechas: readonly FechaDeActividad[],
  delCorredor: readonly RevisionDelCorredor[],
  para?: "externo" | "interno",
  nombresExpediente: readonly string[] = [],
): Revision[] {
  const nuevos = generados.filter((a) => HOJA_DE_CALCULO.test(a.nombre));
  const originales = nuevos.length ? leidos.filter((a) => HOJA_DE_CALCULO.test(a.nombre)).map((a) => ({ nombre: a.nombre, libro: abrirLibro(a) })) : [];
  const abiertos = originales.flatMap(({ libro }) => ("hojas" in libro ? [libro.hojas] : []));
  return nuevos.map((a) => {
    const formulas = delCorredor.find((r) => r.archivo === a.nombre);
    const libro = abrirLibro(a);
    const hojas = "hojas" in libro ? { ...revisarLibro(libro.hojas, abiertos, fechas), corridos: corridosConCodigo(libro.hojas, abiertos) } : null;
    const externos = para === "externo" && "hojas" in libro ? problemasExternoLibro(libro.hojas, abiertos, nombresExpediente) : [];
    const original = originales.find((o) => o.nombre === formulas?.original);
    const sinRevisar =
      "motivo" in libro ? [`No comprobé las hojas ni las barras de «${a.nombre}»: ${libro.motivo}.`]
      : original && "motivo" in original.libro ? [`No comparé las hojas de este archivo con las de «${original.nombre}»: el original ${original.libro.motivo}.`]
      : [];
    // Con varios libros en la misma entrega, cada línea dice de cuál habla.
    const nombrar = (lineas: readonly string[] = []) => (nuevos.length > 1 ? lineas.map((l) => `${a.nombre}: ${l}`) : [...lineas]);
    return {
      archivo: a.nombre,
      graves: nombrar(formulas?.graves),
      problemas: nombrar([...(formulas?.problemas ?? []), ...(hojas?.problemas ?? []), ...externos]),
      porDeclarar: nombrar(hojas?.porDeclarar),
      sinComprobar: nombrar(hojas?.sinComprobar),
      cambios: [...nombrar([...(formulas?.avisos ?? []), ...(hojas?.cambios ?? [])]), ...sinRevisar],
      corridos: hojas?.corridos ?? [],
    };
  });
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
  /** Anota un libro abierto por ejecutarCodigo para cotejarlo con generarExcel sin releerlo. */
  alAbrirLibro?: (nombre: string, bytes: Uint8Array) => void;
};

/**
 * Lo que comparten las herramientas que corren código en un turno: los
 * originales, que se descargan una vez, y la revisión y entrega de los
 * archivos, con las devoluciones contadas entre todas.
 */
export function tallerDeCodigo({ proyectoId, documentos, agregarDescargas, alDevolver, alAbrirLibro }: Opciones) {
  let devoluciones = 0;
  let entregado = false;
  /**
   * Los libros que Hugo leyó con leerCronograma, por documento: «leído» si
   * cambiarCronograma los puede correr, «entregado» si ya salió corrido y «con
   * código» si no pudo. Con «avisado» ya se le dijo y puede abrirlo.
   */
  const cronogramas = new Map<string, "leido" | "entregado" | "avisado" | "con codigo">();
  /** Del más viejo al más nuevo, uno por nombre. */
  const previos: Previo[] = [];
  const recordar = (nuevo: Previo) => {
    const mismo = previos.findIndex((p) => p.nombres[0] === nuevo.nombres[0]);
    if (mismo >= 0) previos.splice(mismo, 1);
    previos.push(nuevo);
    while (previos.reduce((t, p) => t + p.bytes.length, 0) > MAX_BYTES_PREVIOS) previos.shift();
  };
  /** Los archivos sin problemas de una ejecución que se devolvió por otro. Salen con la corrección si el script no los hace de nuevo. */
  const retenidos = new Map<string, { archivo: Archivo; script: CodigoGuardado; lineas: readonly string[] }>();
  /** Los archivos que ya salieron en este turno, sin extensión. */
  const salieron = new Set<string>();
  /** Guarda los archivos con su script y los deja como descargas del turno. */
  const entregar = async (nuevos: readonly Archivo[], script: CodigoGuardado, lineas: readonly string[]) => {
    const hechos = new Set(nuevos.map((a) => claveSalida(a.nombre)));
    const guardados = [...retenidos].flatMap(([clave, r]) => (hechos.has(clave) ? [] : [r]));
    const porRevisar = [...lineas, ...guardados.flatMap((r) => r.lineas)];
    const salen = [...nuevos.map((archivo) => ({ archivo, script })), ...guardados].filter(({ archivo }) => archivo.nombre.split(".").at(-1)!.toLowerCase() in MIME);
    // «Dotación» y «Dotacion» se descargan con el mismo nombre, y uno taparía al otro.
    const usados = new Map<string, number>();
    const generados = await Promise.all(
      (agregarDescargas ? salen : []).map(async ({ archivo: { nombre, bytes }, script: { codigo, archivosUsados } }) => {
        const extension = nombre.split(".").at(-1)!.toLowerCase();
        const vez = (usados.get(claveSalida(nombre)) ?? 0) + 1;
        usados.set(claveSalida(nombre), vez);
        const archivo: ArchivoHugo = { carpeta: proyectoId, archivo: `${crypto.randomUUID()}-${nombreSalida(nombre)}${vez > 1 ? `-${vez}` : ""}.${extension}` };
        await subirArchivo(rutaArchivo(archivo), bytes, MIME[extension]);
        // Sin el script el archivo se entrega igual: solo costaría más cambiarlo después.
        const fuente = new TextEncoder().encode(JSON.stringify({ codigo, archivosUsados } satisfies CodigoGuardado));
        await subirArchivo(rutaFuente(archivo), fuente, "application/json").catch((err: unknown) => console.error("No se guardó el script del archivo", err));
        return { nombre: nombreVisible(archivo.archivo), archivo };
      }),
    );
    retenidos.clear();
    agregarDescargas?.(generados.map((g) => g.archivo), porRevisar);
    for (const g of generados) salieron.add(sinExtension(g.nombre));
    if (generados.some((g) => g.nombre.endsWith(".xlsx"))) {
      entregado = true;
      alDevolver?.(null);
    }
    return { generados, porRevisar };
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
   * `formulas` es lo que el corredor encontró en cada Excel. Uno con fórmulas
   * que dan error no sale ni con aviso, y los demás de la misma ejecución sí.
   */
  const entregarRevisado = async (
    archivos: readonly Archivo[],
    script: CodigoGuardado,
    leidos: readonly Archivo[],
    fechas: readonly FechaDeActividad[],
    { aMano = false, avisos = [], formulas = [], para }: { aMano?: boolean; avisos?: readonly string[]; formulas?: readonly RevisionDelCorredor[]; para?: "externo" | "interno" } = {},
  ) => {
    const revisiones = agregarDescargas ? revisarExcel(archivos, leidos, fechas, formulas, para, documentos.map((d) => d.nombre)) : [];
    const conError = revisiones.filter((r) => r.graves.length);
    const graves = conError.flatMap((r) => r.graves);
    const buenas = revisiones.filter((r) => !r.graves.length);
    const salen = archivos.filter((a) => !conError.some((r) => r.archivo === a.nombre));
    const corridos = aMano ? revisiones.flatMap((r) => r.corridos) : [];
    const porRevisar = [
      ...conError.map((r) => `No se entregó «${r.archivo}»: tiene fórmulas que dan error.`),
      ...buenas.flatMap((r) => r.problemas),
      ...(corridos.length ? [`Las fechas de «${corridos.join("», «")}» se movieron con código y no con la herramienta de cronogramas. Revisa cada barra.`] : avisos),
      ...buenas.flatMap((r) => r.cambios),
      ...buenas.flatMap((r) => r.sinComprobar),
    ];
    const problemas = corridos.length ? corridos : [...graves, ...revisiones.flatMap((r) => r.problemas), ...revisiones.flatMap((r) => r.porDeclarar)];
    if (problemas.length && devoluciones < MAX_DEVOLUCIONES) {
      devoluciones++;
      const conProblema = new Set(revisiones.filter((r) => r.graves.length || r.problemas.length || r.porDeclarar.length).map((r) => r.archivo));
      for (const archivo of corridos.length ? [] : archivos) {
        const r = revisiones.find((x) => x.archivo === archivo.nombre);
        if (conProblema.has(archivo.nombre)) retenidos.delete(claveSalida(archivo.nombre));
        else retenidos.set(claveSalida(archivo.nombre), { archivo, script, lineas: r ? [...r.cambios, ...r.sinComprobar] : [] });
      }
      const sinProblema = [...retenidos.values()].map((r) => r.archivo.nombre);
      // Si el tiempo se acaba, sale lo que se pueda entregar. Sin ningún Excel bueno vale el rescate anterior, si lo hay.
      if (!entregado && salen.some((a) => HOJA_DE_CALCULO.test(a.nombre))) alDevolver?.(async () => void (await entregar(salen, script, porRevisar)));
      return corridos.length ? { problemas, corridos } : { problemas, graves, sinProblema };
    }
    if (graves.length && !salen.length && !retenidos.size) return { problemas: graves, graves };
    return { graves, ...(await entregar(salen, script, porRevisar)) };
  };

  return { documentos, expediente: expedienteBuscable(documentos), entregaArchivos: Boolean(agregarDescargas), original, buscar, cronogramas, entregarRevisado, alAbrirLibro, previos, recordar };
}

export type Taller = ReturnType<typeof tallerDeCodigo>;

/** Lo que acompaña a un Excel entregado con algo por mirar. */
export const conPorRevisar = (porRevisar: readonly string[]) =>
  porRevisar.length ? { porRevisar, avisoRevision: "La aplicación le muestra esta lista al equipo bajo tu respuesta. No digas lo contrario, como que las duraciones quedaron iguales, y explica en una frase por qué cambió lo que cambió." } : {};
