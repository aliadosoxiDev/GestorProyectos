import { agruparCapas, MIME_CAPA } from "@/lib/capas-mapa";

/**
 * Carpeta de los archivos soltados. El navegador llena `webkitRelativePath`
 * al elegir una carpeta con el botón, pero no al arrastrarla.
 */
const carpetas = new WeakMap<File, string>();

const carpetaDeRuta = (ruta: string) => ruta.slice(0, Math.max(0, ruta.lastIndexOf("/")));

export function recordarRuta(archivo: File, ruta: string): File {
  carpetas.set(archivo, carpetaDeRuta(ruta));
  return archivo;
}

/** Fecha fija dentro del .zip: la misma capa da siempre la misma huella y se reconoce como repetida. */
const FECHA_ZIP = new Date(Date.UTC(2000, 0, 1));

export type ArchivosEmpaquetados = {
  archivos: File[];
  /** Capas que no se pueden subir. */
  fallos: string[];
  /** Capas que se suben, pero con algo que Hugo no va a poder leer. */
  avisos: string[];
};

/**
 * Junta los archivos de cada capa de mapa en un solo .zip y deja el resto
 * igual. Se llama antes de validar y subir una selección.
 */
export async function empaquetarCapas(seleccion: readonly File[]): Promise<ArchivosEmpaquetados> {
  const { capas, resto } = agruparCapas(seleccion, (a) => carpetas.get(a) ?? carpetaDeRuta(a.webkitRelativePath ?? ""));
  const fallos: string[] = [];
  const avisos: string[] = [];
  if (capas.length === 0) return { archivos: resto, fallos, avisos };

  const paquetes: File[] = [];
  for (const { nombre, archivos, extensiones } of capas) {
    if (!extensiones.includes("shp")) {
      fallos.push(`${nombre}: falta el archivo .shp de esta capa de mapa. Selecciona todos sus archivos juntos`);
      continue;
    }
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const ordenados = [...archivos].sort((a, b) => (a.name < b.name ? -1 : 1));
      for (const archivo of ordenados) zip.file(archivo.name, await archivo.arrayBuffer(), { date: FECHA_ZIP });
      const contenido = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
      paquetes.push(new File([contenido], `${nombre}.zip`, { type: MIME_CAPA }));
    } catch {
      fallos.push(`${nombre}: no se pudieron leer los archivos de esta capa de mapa`);
      continue;
    }
    const sinPrj = !extensiones.includes("prj");
    const sinDbf = !extensiones.includes("dbf");
    if (sinPrj && sinDbf) avisos.push(`${nombre}.zip se sube sin los archivos .prj y .dbf. Hugo no podrá ubicar la capa en el mapa ni leer sus atributos.`);
    else if (sinPrj) avisos.push(`${nombre}.zip se sube sin el archivo .prj. Hugo no podrá ubicar la capa en el mapa.`);
    else if (sinDbf) avisos.push(`${nombre}.zip se sube sin el archivo .dbf. Hugo no podrá leer sus atributos.`);
  }
  return { archivos: [...resto, ...paquetes], fallos, avisos };
}
