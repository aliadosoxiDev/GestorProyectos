import "server-only";
import type { MotivoVersionModelo } from "@/db/schema";
import { guardarModeloMga } from "../data/guardar-modelo-mga";
import { obtenerFuentesModelo } from "../data/obtener-fuentes-modelo";
import { obtenerModeloMga } from "../data/obtener-modelo-mga";
import { registrarVersionModeloMga } from "../data/registrar-version-modelo-mga";
import { armarModelo, fuentesDe, hayFuentes } from "../domain/armado";

/**
 * Arma o vuelve a armar el modelo MGA con lo que ya existe del proyecto (la
 * idea aprobada, los árboles de la formulación y el presupuesto), conservando
 * ids y lo que una persona fijó. Sin modelo y sin ninguna fuente no crea nada.
 * Si alguien guardó en el medio, vuelve a leer y lo intenta otra vez.
 * Devuelve la versión guardada, o null si no había de donde armarlo.
 */
export async function armarModeloMga(proyectoId: string): Promise<number | null> {
  for (let intento = 0; intento < 2; intento++) {
    const [fuentes, actual] = await Promise.all([obtenerFuentesModelo(proyectoId), obtenerModeloMga(proyectoId)]);
    if (!fuentes || (!actual && !hayFuentes(fuentes))) return null;

    const modelo = armarModelo(fuentes, actual?.modelo ?? null, new Date());
    const resultado = await guardarModeloMga({
      proyectoId,
      modelo,
      fuentes: fuentesDe(fuentes),
      version: actual?.version ?? 0,
      actualizadoPor: null,
    });
    if (resultado.guardado) return resultado.version;
  }
  throw new Error("El modelo MGA cambió mientras se armaba. Intenta de nuevo.");
}

/**
 * Arma el modelo después de aprobar la idea. Un fallo no deshace la
 * aprobación: queda en el registro y el modelo se puede armar desde el panel.
 */
export async function armarModeloMgaSinBloquear(proyectoId: string): Promise<void> {
  await armarModeloMga(proyectoId).catch((err: unknown) => console.error("armarModeloMga: no se pudo armar el modelo:", err));
}

/**
 * Foto inmutable del modelo al declarar el proyecto listo o al radicarlo. Si
 * todavía no tenía modelo, lo arma antes con lo que haya. Un fallo queda en
 * el registro y no deshace el cambio de estado, que ya ocurrió.
 */
export async function fotografiarModeloMga(proyectoId: string, motivo: MotivoVersionModelo, creadaPor: string | null): Promise<void> {
  try {
    if (!(await obtenerModeloMga(proyectoId))) await armarModeloMga(proyectoId);
    await registrarVersionModeloMga({ proyectoId, motivo, creadaPor });
  } catch (err) {
    console.error(`fotografiarModeloMga: no se pudo guardar la foto (${motivo}):`, err);
  }
}
