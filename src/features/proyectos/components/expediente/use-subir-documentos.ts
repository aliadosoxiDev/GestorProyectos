"use client";

import { useState, useTransition } from "react";
import type { DocumentoVisor } from "@/features/expediente/types";
import { enParalelo } from "@/lib/en-paralelo";
import { AVISO_VERSION_NUEVA, esVersionObsoleta } from "@/lib/version-obsoleta";
import { esDeSistema } from "@/features/expediente/domain/archivos-ignorados";
import { empaquetarCapas, recordarRuta, type ArchivosEmpaquetados } from "./empaquetar-capas";
import { huellaArchivo, subirDatosAlExpediente, validarArchivo } from "./subir-al-expediente";

/** Archivos que se suben a la vez: en serie, 500 archivos tardan varios minutos. */
export const SUBIDAS_SIMULTANEAS = 6;

export type DocumentoSubido = { id: string; nombre: string; mimeType: string; tamanoBytes: number };

/** Qué hacer con un archivo que se llama igual que un documento del expediente. */
export type ModoRepetidos = "reemplazar" | "ambos";

/**
 * Los archivos soltados, entrando en las carpetas y sus subcarpetas. Las
 * entradas se piden antes del primer `await`: el navegador vacía el
 * `DataTransfer` al terminar el evento.
 */
export async function archivosSoltados(datos: DataTransfer): Promise<File[]> {
  const entradas = Array.from(datos.items, (i) => i.webkitGetAsEntry()).filter((e) => e !== null);
  if (entradas.length === 0) return Array.from(datos.files);
  return (await Promise.all(entradas.map(leerEntrada))).flat();
}

async function leerEntrada(entrada: FileSystemEntry): Promise<File[]> {
  if (entrada.isFile) {
    const archivo = await new Promise<File>((ok, falla) => (entrada as FileSystemFileEntry).file(ok, falla));
    return [recordarRuta(archivo, entrada.fullPath)];
  }
  const lector = (entrada as FileSystemDirectoryEntry).createReader();
  const hijos: FileSystemEntry[] = [];
  // Entrega el contenido por tandas (100 en Chrome): se pide hasta que llegue vacía.
  for (;;) {
    const tanda = await new Promise<FileSystemEntry[]>((ok, falla) => lector.readEntries(ok, falla));
    if (tanda.length === 0) break;
    hijos.push(...tanda);
  }
  return (await Promise.all(hijos.map(leerEntrada))).flat();
}

export type OpcionesSubida = {
  proyectoId: string;
  /**
   * Documentos que ya están en el expediente. Subir uno con el mismo nombre
   * ofrece reemplazarlo con una versión nueva o conservar ambos. Los que vienen
   * de Google Drive se cambian allá, así que no se ofrecen para reemplazar.
   */
  existentes?: readonly Pick<DocumentoVisor, "id" | "nombre" | "origen">[];
  /** Avisa de cada documento nuevo registrado, para quien lleve su propia lista. Los reemplazos no lo llaman. */
  onSubido?: (documento: DocumentoSubido) => void;
};

export type Subida = ReturnType<typeof useSubirDocumentos>;

/** La subida de archivos al expediente, con su avance y sus avisos, sin decidir cómo se eligen. */
export function useSubirDocumentos({ proyectoId, onSubido, existentes = [] }: OpcionesSubida) {
  const [pendiente, iniciar] = useTransition();
  const [progreso, setProgreso] = useState<string | null>(null);
  const [errores, setErrores] = useState<string[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  /** Archivos en espera de que la persona decida qué hacer con los que se llaman igual. */
  const [repetidos, setRepetidos] = useState<{ paquete: ArchivosEmpaquetados; nombres: string[] } | null>(null);

  const reemplazables = new Map(existentes.filter((d) => d.origen !== "drive").map((d) => [d.nombre, d.id]));

  async function subir(archivos: File[]) {
    const seleccion = archivos.filter((a) => !esDeSistema(a.name));
    if (seleccion.length === 0) return;
    setErrores([]);
    setAvisos([]);
    const paquete = await empaquetarCapas(seleccion);
    const lista = paquete.archivos;
    const nombres = lista.filter((a) => reemplazables.has(a.name)).map((a) => a.name);
    if (nombres.length > 0) {
      setRepetidos({ paquete, nombres });
      return;
    }
    cargar(paquete, "ambos");
  }

  function cargar(paquete: ArchivosEmpaquetados, modo: ModoRepetidos) {
    const lista = paquete.archivos;
    setRepetidos(null);
    // Fuera de la transición: dentro, el avance no se pintaría hasta que termine el primer archivo.
    setProgreso(`Subiendo 0 de ${lista.length}`);

    iniciar(async () => {
      const fallos = [...paquete.fallos];
      const sinCambios: string[] = [];
      const copias: string[] = [];
      /** Huella y nombre de cada archivo nuevo de esta tanda: una carpeta repite archivos en sus subcarpetas. */
      const enEstaTanda = new Map<string, string>();

      // Una pestaña de un deploy anterior falla con todos los archivos: se corta al primero.
      let versionObsoleta = false;
      let terminados = 0;
      await enParalelo(lista, SUBIDAS_SIMULTANEAS, async (archivo) => {
        if (versionObsoleta) return;
        try {
          // Misma validación que el servidor, para fallar antes de subir.
          const validacion = validarArchivo(proyectoId, archivo);
          if (!validacion.success) throw new Error(validacion.error.issues[0].message);
          const datos = validacion.data;
          const reemplazaA = modo === "reemplazar" ? (reemplazables.get(datos.nombre) ?? null) : null;
          const sha256 = await huellaArchivo(archivo).catch(() => null);
          // Un reemplazo lo compara el servidor con la versión actual. Un archivo nuevo no se sube si ya está.
          if (sha256 && !reemplazaA) {
            const igual = enEstaTanda.get(sha256);
            if (igual) {
              copias.push(`${datos.nombre} es idéntico a ${igual}, que va en esta misma subida. Se subió una sola vez.`);
              return;
            }
            enEstaTanda.set(sha256, datos.nombre);
          }
          const subida = await subirDatosAlExpediente(archivo, datos, { sha256, reemplazaA });
          if (subida.estado === "duplicado") {
            copias.push(`${datos.nombre} es idéntico a ${subida.de}, que ya está en el expediente. No se subió.`);
            return;
          }
          if (subida.estado === "sinCambios") sinCambios.push(datos.nombre);
          else if (!reemplazaA) onSubido?.({ id: subida.id, nombre: datos.nombre, mimeType: datos.mimeType, tamanoBytes: datos.tamanoBytes });
        } catch (e) {
          if (esVersionObsoleta(e)) versionObsoleta = true;
          else fallos.push(`${archivo.name}: ${e instanceof Error ? e.message : "error desconocido"}`);
        } finally {
          terminados++;
          setProgreso(`Subiendo ${terminados} de ${lista.length}: ${archivo.name}`);
        }
      });

      setErrores(versionObsoleta ? [AVISO_VERSION_NUEVA, ...fallos] : fallos);
      setAvisos([...paquete.avisos, ...sinCambios.map((n) => `${n} es igual a la versión actual. No se creó una versión nueva.`), ...copias]);
      setProgreso(null);
    });
  }

  /** Sube lo que se soltó en la página. Debe llamarse directo desde el evento `drop`. */
  function soltar(datos: DataTransfer) {
    if (pendiente) return;
    archivosSoltados(datos)
      .then(subir)
      .catch(() => setErrores(["No se pudo leer la carpeta. Intenta elegirla con el botón."]));
  }

  return {
    pendiente,
    progreso,
    errores,
    avisos,
    repetidos: repetidos?.nombres ?? null,
    subir,
    soltar,
    resolverRepetidos: (modo: ModoRepetidos) => repetidos && cargar(repetidos.paquete, modo),
    cancelarRepetidos: () => setRepetidos(null),
  };
}
