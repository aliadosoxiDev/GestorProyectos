import "server-only";
import type { PiezaDelAlcance, Proyecto } from "@/db/schema";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import { cambiosDesde } from "@/features/alcance/domain/atrasados";
import { alcanceCerrado } from "@/features/alcance/domain/estados";
import { obtenerUltimaEvaluacion } from "@/features/evaluaciones/data/obtener-ultima-evaluacion";
import { evaluacionEnProceso, evaluacionVencida } from "@/features/evaluaciones/domain/estados";
import { motivoParaNoEvaluar } from "@/features/evaluaciones/server/lanzar-evaluacion";
import { formatosEnProceso } from "@/features/formatos/domain/estados";
import { formulacionEnProceso, formulacionVencida } from "@/features/formulacion/domain/estados";
import { motivoParaNoRedactar } from "@/features/formulacion/server/lanzar-formulacion";
import { ideacionEnProceso, ideacionVencida } from "@/features/ideacion/domain/estados";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { motivoParaNoArmar } from "@/features/presupuesto/server/lanzar-armado";
import { pasoDelAlcance } from "../domain/aviso-alcance";
import { obtenerAtrasadosPagina, obtenerFormatosPagina, obtenerFormulacionPagina, obtenerIdeacionPagina } from "./consultas-pagina";

/** Si Hugo ya está rehaciendo la pieza: su panel lo muestra y el aviso sobra. */
async function enMarcha(pieza: PiezaDelAlcance, proyecto: Proyecto): Promise<boolean> {
  if (pieza === "idea") {
    const ultima = await obtenerIdeacionPagina(proyecto.id);
    return Boolean(ultima && ideacionEnProceso(ultima.estado) && !ideacionVencida(ultima));
  }
  if (pieza === "formatos") {
    const vista = await obtenerFormatosPagina(proyecto);
    return vista.arrancando || formatosEnProceso(vista.formatos);
  }
  if (pieza === "evaluacion") {
    const ultima = await obtenerUltimaEvaluacion(proyecto.id);
    return Boolean(ultima && evaluacionEnProceso(ultima.estado) && !evaluacionVencida(ultima));
  }
  if (pieza === "documento") {
    const ultima = await obtenerFormulacionPagina(proyecto.id);
    return Boolean(ultima && formulacionEnProceso(ultima.estado) && !formulacionVencida(ultima));
  }
  return false;
}

async function sePuedeRehacer(pieza: PiezaDelAlcance, proyecto: Proyecto): Promise<boolean> {
  switch (pieza) {
    case "idea":
      return proyecto.estado === "ideacion";
    case "formatos":
      return (await obtenerFormatosPagina(proyecto)).ideaAprobada;
    case "presupuesto":
      return (await motivoParaNoArmar(proyecto.id)) === null;
    case "evaluacion":
      return (await motivoParaNoEvaluar(proyecto.id)) === null;
    case "mga":
      return modeloEditableEn(proyecto.estado);
    case "documento":
      return (await motivoParaNoRedactar(proyecto.id)) === null;
  }
}

/** Qué cambió desde que se hizo una pieza y qué le toca al equipo. Null si está al día o Hugo ya la rehace. */
export async function obtenerAvisoAlcance(proyecto: Proyecto, pieza: PiezaDelAlcance) {
  if (alcanceCerrado(proyecto.estado)) return null;
  const atrasados = await obtenerAtrasadosPagina(proyecto.id);
  const atrasado = atrasados.find((a) => a.pieza === pieza);
  if (!atrasado || (await enMarcha(pieza, proyecto))) return null;

  const [cambios, ideacion, sePuede] = await Promise.all([listarCambiosAlcance(proyecto.id), obtenerIdeacionPagina(proyecto.id), sePuedeRehacer(pieza, proyecto)]);
  const ideaPorAprobar = proyecto.estado === "ideacion" && Boolean(ideacion && (ideacion.estado === "esperando_revision" || ideacionEnProceso(ideacion.estado)));
  return {
    proyectoId: proyecto.id,
    pieza,
    hechoEn: atrasado.hechoEn,
    cambios: cambiosDesde(cambios, atrasado.hechoEn),
    paso: pasoDelAlcance({ pieza, atrasadas: atrasados.map((a) => a.pieza), ideaPorAprobar, sePuede }),
  };
}

export type VistaAvisoAlcance = NonNullable<Awaited<ReturnType<typeof obtenerAvisoAlcance>>>;
