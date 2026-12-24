import "server-only";
import type { FilaPresupuesto, Proyecto } from "@/db/schema";
import { descargarOriginal } from "@/features/referencia/server/descarga-original";
import { buscarDocumento } from "@/features/referencia/server/indice";
import { ARCHIVOS_PRESUPUESTO, type ArchivoPresupuesto } from "../domain/archivos";
import { hoyEnColombia } from "../domain/fecha";
import { certificadoPreciosUnitarios } from "./certificado";
import { libroCronograma } from "./excel-cronograma";
import { libroPresupuesto } from "./excel-presupuesto";
import { libroRiesgos } from "./excel-riesgos";

const TIPOS_MIME = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

/** La plantilla vigente, de la biblioteca de referencia. */
async function plantilla(id: string) {
  const referencia = await buscarDocumento(id);
  if (!referencia) throw new Error(`La biblioteca no tiene ${id}`);
  return descargarOriginal(referencia);
}

/** Nombre del archivo descargado: el tipo y el nombre del proyecto, sin caracteres que los sistemas de archivos rechazan. */
function nombreArchivo(archivo: ArchivoPresupuesto, proyecto: Pick<Proyecto, "nombre">) {
  const { etiqueta, extension } = ARCHIVOS_PRESUPUESTO[archivo];
  const limpio = proyecto.nombre.replace(/[\\/:*?"<>|\n\r]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${etiqueta} ${limpio}.${extension}`;
}

/** Arma el archivo desde los datos guardados. Null si todavía no hay presupuesto o cronograma. */
export async function generarArchivoPresupuesto(
  archivo: ArchivoPresupuesto,
  proyecto: Pick<Proyecto, "nombre" | "departamento" | "municipios" | "opcion" | "lineaInversion">,
  fila: Pick<FilaPresupuesto, "presupuesto" | "cronograma">,
) {
  const { plantilla: id, extension } = ARCHIVOS_PRESUPUESTO[archivo];
  let bytes: Uint8Array;
  if (archivo === "cronograma") {
    if (!fila.cronograma) return null;
    bytes = await libroCronograma(await plantilla(id), { cronograma: fila.cronograma });
  } else if (archivo === "riesgos") {
    if (!fila.presupuesto?.riesgos) return null;
    bytes = await libroRiesgos(await plantilla(id), { proyecto, presupuesto: fila.presupuesto, fecha: hoyEnColombia() });
  } else {
    if (!fila.presupuesto) return null;
    bytes =
      archivo === "presupuesto"
        ? await libroPresupuesto(await plantilla(id), { nombre: proyecto.nombre, presupuesto: fila.presupuesto })
        : await certificadoPreciosUnitarios(await plantilla(id), {
            nombre: proyecto.nombre,
            lugar: { departamento: proyecto.departamento, municipios: proyecto.municipios },
            presupuesto: fila.presupuesto,
            anio: Number(hoyEnColombia().slice(0, 4)),
          });
  }
  return { bytes, nombre: nombreArchivo(archivo, proyecto), tipo: TIPOS_MIME[extension] };
}

/** El archivo como descarga, con su nombre en UTF-8 y uno simple para los navegadores viejos. */
export function respuestaArchivo(archivo: ArchivoPresupuesto, generado: NonNullable<Awaited<ReturnType<typeof generarArchivoPresupuesto>>>) {
  const simple = `${archivo}.${ARCHIVOS_PRESUPUESTO[archivo].extension}`;
  return new Response(new Uint8Array(generado.bytes), {
    headers: {
      "Content-Type": generado.tipo,
      "Content-Disposition": `attachment; filename="${simple}"; filename*=UTF-8''${encodeURIComponent(generado.nombre)}`,
      "Cache-Control": "no-store",
    },
  });
}
