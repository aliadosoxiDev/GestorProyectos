import "server-only";
import { expedienteMga } from "../data/expediente-mga";
import { pendientesModelo } from "../domain/evidencia";
import { listarVersionesModeloMga } from "../data/listar-versiones-modelo-mga";
import { obtenerFuentesModelo } from "../data/obtener-fuentes-modelo";
import { obtenerModeloMga } from "../data/obtener-modelo-mga";
import { obtenerProductosDnp } from "../data/obtener-productos-dnp";
import { arbolSinCitas, fuentesCambiaron, fuentesDe, hayFuentes } from "../domain/armado";
import { codigosDnp, revisarCoherencia } from "../domain/coherencia";

/**
 * Lo que muestra el panel del modelo: el modelo vigente, sus fotos, si hay de
 * donde armarlo, si alguna fuente cambió después del último armado y lo que
 * dicen las comprobaciones de coherencia.
 */
export async function obtenerVistaModelo(proyectoId: string) {
  const [fila, fuentes, versiones, documentos] = await Promise.all([
    obtenerModeloMga(proyectoId),
    obtenerFuentesModelo(proyectoId),
    listarVersionesModeloMga(proyectoId),
    expedienteMga(proyectoId),
  ]);
  const catalogo = fila ? await obtenerProductosDnp(codigosDnp(fila.modelo)) : null;
  return {
    soportes: documentos.map(({ documentoId, versionId, documento }) => ({ documentoId, versionId, documento, sugerencias: null })),
    presupuesto: fuentes?.presupuesto?.presupuesto ?? null,
    /** El cronograma, para repartir la inversión por año en la evaluación económica. */
    cronograma: fuentes?.presupuesto?.presupuesto ? (fuentes.presupuesto.cronograma ?? null) : null,
    versionPresupuesto: fuentes?.presupuesto?.version ?? 0,
    pendientes: fila ? pendientesModelo(fila.modelo, documentos) : [],
    fila,
    versiones,
    hayFuentes: fuentes ? hayFuentes(fuentes) : false,
    hayDocumento: Boolean(fuentes?.formulacion),
    /** El del documento técnico: de él salen los fines y los medios indirectos, que el modelo no guarda. */
    arbolObjetivos: arbolSinCitas(fuentes?.formulacion?.arbolObjetivos ?? null),
    /** Municipios de la ficha, para los sitios. */
    municipios: fuentes?.proyecto.municipios ?? [],
    /** Componentes del presupuesto con sus ítems, para atar un producto al que lo costea y cada ítem a su actividad. */
    componentes: (fuentes?.presupuesto?.presupuesto?.componentes ?? []).map((c) => ({ id: c.id, nombre: c.nombre, partidas: c.partidas.map((p) => ({ id: p.id, texto: p.concepto })) })),
    desactualizado: Boolean(fila && fuentes && fuentesCambiaron(fila.fuentes, fuentesDe(fuentes))),
    coherencia: fila
      ? revisarCoherencia(fila.modelo, {
          municipios: fuentes?.proyecto.municipios ?? [],
          linea: fuentes?.proyecto.lineaInversion,
          presupuesto: fuentes?.presupuesto?.presupuesto ?? null,
          catalogo,
          alcance: fuentes?.alcance,
        })
      : [],
  };
}

export type VistaModelo = Awaited<ReturnType<typeof obtenerVistaModelo>>;
