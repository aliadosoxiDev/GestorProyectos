import "server-only";
import { obtenerHiloDeMensaje } from "@/features/conversaciones/data/obtener-hilo-de-mensaje";
import { inngest } from "./client";
import { turnoGuardado } from "./events";

/**
 * Avisa que el equipo deshizo lo que Hugo cambió con una respuesta, para que la
 * memoria del proyecto no lo siga contando como hecho. Va con el id de la
 * respuesta y no el de la pregunta: así no se toma por el turno que ya se
 * sumó. Si el aviso falla, lo deshecho queda deshecho y el error, en el registro.
 */
export async function avisarEdicionDeshecha(proyectoId: string, mensajeId: string): Promise<void> {
  try {
    const hiloId = await obtenerHiloDeMensaje(mensajeId);
    if (hiloId) await inngest.send(turnoGuardado.create({ proyectoId, hiloId, mensajeId }));
  } catch (err) {
    console.error(`avisarEdicionDeshecha: no se pudo poner al día la memoria de ${proyectoId}:`, err);
  }
}
