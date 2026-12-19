import "server-only";
import { listarVersionesModeloMga } from "../data/listar-versiones-modelo-mga";
import { obtenerFuentesModelo } from "../data/obtener-fuentes-modelo";
import { obtenerModeloMga } from "../data/obtener-modelo-mga";
import { fuentesCambiaron, fuentesDe, hayFuentes } from "../domain/armado";
import { revisarCoherencia } from "../domain/coherencia";

/**
 * Lo que muestra el panel del modelo: el modelo vigente, sus fotos, si hay de
 * donde armarlo, si alguna fuente cambió después del último armado y lo que
 * dicen las comprobaciones de coherencia.
 */
export async function obtenerVistaModelo(proyectoId: string) {
  const [fila, fuentes, versiones] = await Promise.all([
    obtenerModeloMga(proyectoId),
    obtenerFuentesModelo(proyectoId),
    listarVersionesModeloMga(proyectoId),
  ]);
  return {
    fila,
    versiones,
    hayFuentes: fuentes ? hayFuentes(fuentes) : false,
    desactualizado: Boolean(fila && fuentes && fuentesCambiaron(fila.fuentes, fuentesDe(fuentes))),
    coherencia: fila
      ? revisarCoherencia(fila.modelo, { municipios: fuentes?.proyecto.municipios ?? [], presupuesto: fuentes?.presupuesto?.presupuesto ?? null })
      : [],
  };
}

export type VistaModelo = Awaited<ReturnType<typeof obtenerVistaModelo>>;
