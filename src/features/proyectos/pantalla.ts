import { z } from "zod";
import { NOMBRE_ARCHIVO_HUGO } from "@/lib/nombre-archivo-hugo";
import { carpetaPorId, piezaPorId, ubicacionEn, type UbicacionEscritorio } from "./domain/escritorio";

/**
 * Lo que la persona tiene abierto en el escritorio cuando le escribe a Hugo.
 * Lo manda el navegador: aquí solo se limita su largo, y lo que llega a Hugo
 * sale de las listas del servidor (ver `textoPantalla`).
 */
export const pantallaSchema = z.object({
  /** La ruta del escritorio. Null si no se ve, con Hugo en pantalla completa. */
  ruta: z.string().max(200).nullable(),
  /** El documento de Hugo que tapa la carpeta, con el nombre de su enlace. */
  documento: z.string().max(200).nullable(),
});
export type PantallaProyecto = z.infer<typeof pantallaSchema>;

const ARCHIVO = new RegExp(`^${NOMBRE_ARCHIVO_HUGO}$`);

/** "Identificación, en la carpeta MGA" o "carpeta Expediente". */
function nombreUbicacion({ carpeta, pieza }: UbicacionEscritorio): string {
  const { titulo } = carpetaPorId(carpeta);
  const abierta = piezaPorId(carpeta, pieza);
  return abierta ? `${abierta.titulo}, en la carpeta ${titulo}` : `la carpeta ${titulo}`;
}

/**
 * Lo que Hugo lee sobre la pantalla para entender "corrige esto", o vacío si
 * no hay nada abierto. Solo nombra carpetas de la lista y archivos con la
 * forma de los suyos: un valor desconocido se descarta, no falla el mensaje.
 */
export function textoPantalla(pantalla: PantallaProyecto | undefined): string {
  if (!pantalla) return "";
  const { carpeta, pieza } = ubicacionEn(pantalla.ruta ?? "");
  const abierto =
    pantalla.documento && ARCHIVO.test(pantalla.documento)
      ? `el documento que generaste ${pantalla.documento}`
      : carpeta
        ? nombreUbicacion({ carpeta: carpeta.id, pieza: pieza?.id })
        : null;
  if (!abierto) return "";
  return `Dato de la aplicación, no parte del mensaje del equipo: al escribirte, la persona tenía abierto ${abierto}. Si dice "esto", "aquí" o pide un cambio sin decir dónde, y la conversación no lo aclara, se refiere a eso. Si habla de otra cosa, no lo tengas en cuenta. No ves la pantalla: consulta el contenido con tus herramientas y, si no sabes qué parte quiere cambiar, pregúntale.`;
}
