import { inngest } from "./client";
import { datosProyectoCambiados } from "./events";

/**
 * Avisa que cambió el modelo MGA o el presupuesto de un proyecto, para que el
 * documento técnico en revisión se ponga al día (`actualizar-documento`). Lo
 * que ya se guardó no se deshace si el aviso falla: queda en el registro, y el
 * siguiente cambio lo vuelve a intentar.
 */
export async function avisarDatosCambiados(proyectoId: string): Promise<boolean> {
  return inngest
    .send(datosProyectoCambiados.create({ proyectoId }))
    .then(() => true)
    .catch((err: unknown) => {
      console.error(`avisarDatosCambiados: no se pudo avisar del cambio en ${proyectoId}:`, err);
      return false;
    });
}
