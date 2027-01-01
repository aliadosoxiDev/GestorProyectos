import "server-only";
import { confirmarCambioAlcance, type ResultadoConfirmar } from "../data/confirmar-cambio-alcance";
import { MOTIVO_CERRADO } from "../domain/estados";
import { resolverCambioSchema } from "../schemas";

export const MOTIVOS_CONFIRMAR_CAMBIO: Record<Exclude<ResultadoConfirmar, "confirmado">, string> = {
  ya_resuelto: "Alguien ya confirmó o descartó este cambio.",
  desactualizado: "El alcance o los municipios cambiaron después de esta propuesta. Descártala y pídele a Hugo que la haga de nuevo.",
  cerrado: MOTIVO_CERRADO,
  ficha_cerrada: "El proyecto ya se evaluó y los municipios de la ficha no se pueden corregir. Descarta este cambio y pide solo el de las sedes.",
};

/**
 * Confirma un cambio de alcance ya propuesto, validando la entrada y volviendo
 * a comprobar vigencia y estado dentro de la transacción de BD.
 */
export async function confirmarCambioDe(datos: {
  proyectoId: string;
  cambioId: string;
  usuario: { id: string; nombre: string };
}): Promise<{ error: string } | null> {
  const { proyectoId, cambioId } = resolverCambioSchema.parse({
    proyectoId: datos.proyectoId,
    cambioId: datos.cambioId,
  });
  const resultado = await confirmarCambioAlcance({ proyectoId, cambioId, usuario: datos.usuario });
  return resultado === "confirmado" ? null : { error: MOTIVOS_CONFIRMAR_CAMBIO[resultado] };
}
