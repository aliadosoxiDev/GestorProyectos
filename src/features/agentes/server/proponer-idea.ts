import "server-only";
import type { AccionMensajeFase, CambioPropuesto } from "@/db/schema";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import type { registroAccion } from "./conversar-fase";

const SIN_PROPONER =
  "Todavía no dejes la tarjeta: lo que pide el equipo cambia el alcance y no hay ningún cambio de alcance por confirmar. En las indicaciones solo lo lee la idea, y el presupuesto, los formatos y los certificados siguen con lo viejo. " +
  "Propónlo primero: proponerAlcanceDesdeLibro si el expediente trae el listado de sedes en Excel (mira sus encabezados con verHojasExcel), o proponerCambioAlcance si es puntual. " +
  "Después vuelve a llamar a esta herramienta. Si no hay un listado con qué proponerlo, llámala otra vez igual y dile al equipo qué archivo falta.";

/**
 * Deja la tarjeta para idear. Si el pedido cambia qué cubre el proyecto, antes
 * pide proponerlo en el alcance: escrito solo en las indicaciones, las demás
 * partes no se enteran. Lo pide una vez por turno, porque a veces no hay listado.
 */
export function proponedorDeIdea(proyectoId: string, registro: Pick<ReturnType<typeof registroAccion>, "anotar">) {
  let avisado = false;
  return async ({ indicaciones, cambios, cambiaAlcance, sobre }: { indicaciones: string; cambios: CambioPropuesto[]; cambiaAlcance: boolean; sobre?: AccionMensajeFase["sobre"] }) => {
    const propuesto = cambiaAlcance && (await listarCambiosAlcance(proyectoId)).some((c) => c.estado === "pendiente");
    if (cambiaAlcance && !propuesto && !avisado) {
      avisado = true;
      return { error: SIN_PROPONER };
    }
    return registro.anotar({
      tipo: "idear",
      indicaciones,
      ...(sobre && { sobre }),
      ...(cambios.length > 0 && { cambios }),
      ...(cambiaAlcance && { alcance: propuesto ? ("propuesto" as const) : ("sin-proponer" as const) }),
    });
  };
}
