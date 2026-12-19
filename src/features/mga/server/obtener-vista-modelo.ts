import "server-only";
import { listarVersionesModeloMga } from "../data/listar-versiones-modelo-mga";
import { obtenerFuentesModelo } from "../data/obtener-fuentes-modelo";
import { obtenerModeloMga } from "../data/obtener-modelo-mga";
import { obtenerProductosDnp } from "../data/obtener-productos-dnp";
import { fuentesCambiaron, fuentesDe, hayFuentes } from "../domain/armado";
import { codigosDnp, revisarCoherencia } from "../domain/coherencia";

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
  const catalogo = fila ? await obtenerProductosDnp(codigosDnp(fila.modelo)) : null;
  return {
    fila,
    versiones,
    hayFuentes: fuentes ? hayFuentes(fuentes) : false,
    /** Municipios de la ficha, para los sitios. */
    municipios: fuentes?.proyecto.municipios ?? [],
    /** Componentes del presupuesto, para atar un producto al que lo costea. */
    componentes: (fuentes?.presupuesto?.presupuesto?.componentes ?? []).map((c) => ({ id: c.id, nombre: c.nombre })),
    desactualizado: Boolean(fila && fuentes && fuentesCambiaron(fila.fuentes, fuentesDe(fuentes))),
    coherencia: fila
      ? revisarCoherencia(fila.modelo, {
          municipios: fuentes?.proyecto.municipios ?? [],
          presupuesto: fuentes?.presupuesto?.presupuesto ?? null,
          catalogo,
        })
      : [],
  };
}

export type VistaModelo = Awaited<ReturnType<typeof obtenerVistaModelo>>;
