import "server-only";
import { marcarDocumentoCambiado } from "../data/marcar-documento-cambiado";
import { obtenerDatosDocumento } from "../data/obtener-datos-documento";
import { obtenerFormulacionEnRevision } from "../data/obtener-formulacion-en-revision";
import { huellaDocumento } from "../domain/huella-documento";
import { documentoConDatos } from "../vistas";

/**
 * Si el documento técnico en revisión, resuelto con el modelo MGA y el
 * presupuesto de ahora, ya no es el que validó el validador, lo marca como
 * editado para que se vuelva a validar y a armar. Así un cambio en los datos
 * llega al documento sin redactar otra vez, y nadie aprueba un PDF con
 * cifras de antes. Devuelve la formulación marcada, o null si estaba al día.
 */
export async function marcarSiCambiaronLosDatos(proyectoId: string): Promise<string | null> {
  const formulacion = await obtenerFormulacionEnRevision(proyectoId);
  if (!formulacion?.documento) return null;
  const datos = await obtenerDatosDocumento(proyectoId);
  if (formulacion.validacion?.huella === huellaDocumento(documentoConDatos(formulacion.documento, datos))) return null;
  const marcada = await marcarDocumentoCambiado({ formulacionId: formulacion.id, edicion: formulacion.edicionesDocumento });
  return marcada ? formulacion.id : null;
}
