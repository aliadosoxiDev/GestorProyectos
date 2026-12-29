import "server-only";
import type { OrigenIdeacion, RespuestaIdea } from "@/db/schema";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { inngest } from "@/inngest/client";
import { ideacionSolicitada } from "@/inngest/events";
import { pasoDelAjuste } from "../conversacion";
import { crearIdeacion } from "../data/crear-ideacion";
import { marcarIdeacionFallida } from "../data/marcar-ideacion-fallida";
import { obtenerUltimaIdeacion } from "../data/obtener-ultima-ideacion";
import { registrarRevisionIdea } from "../data/registrar-revision-idea";
import { ideacionEnProceso, ideacionReintentable, limiteVencimiento } from "../domain/estados";

/** Registra la ideación y la manda a Inngest. Una nueva hereda las decisiones del equipo de la idea en que se basa. */
export async function lanzarIdeacion(valores: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
  basadaEn: { id: string; respuestas: RespuestaIdea[] } | null;
  origen: OrigenIdeacion;
  hiloId: string;
  reintentoDe?: string;
  eleccion?: EleccionModelo;
}) {
  const { eleccion, reintentoDe, ...datos } = valores;
  const ideacion = await crearIdeacion({
    ...datos,
    basadaEn: valores.basadaEn?.id ?? null,
    respuestas: valores.basadaEn?.respuestas ?? [],
  });
  try {
    await inngest.send(ideacionSolicitada.create({ ideacionId: ideacion.id, proyectoId: valores.proyectoId, reintentoDe, ...eleccion }));
  } catch (err) {
    await marcarIdeacionFallida({
      ideacionId: ideacion.id,
      error: err instanceof Error ? err.message : "No se pudo encolar la ideación",
    });
    throw err;
  }
}

/**
 * Revisa si se puede idear ahora y de qué idea parte la nueva. Solo en
 * Ideación y si no hay otra corriendo: una que dejó de avanzar se da por
 * vencida. Lanza un error con el motivo si no se puede.
 */
export async function prepararIdeacion(proyectoId: string) {
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) throw new Error("Proyecto no encontrado");
  if (estado !== "ideacion") throw new Error("Solo se idea un proyecto en ideación");

  const ultima = await obtenerUltimaIdeacion(proyectoId);
  // Se decide antes de marcar la vencida: después de marcarla también es un reintento.
  const reintento = ideacionReintentable(ultima);
  if (ultima?.estado === "esperando_respuestas") throw new Error("Hugo espera tus respuestas para seguir con la idea");
  if (ultima && ideacionEnProceso(ultima.estado)) {
    // Una corrida cancelada o perdida en Inngest deja la ideación en proceso: si no avanza hace rato, se da por vencida.
    const vencida = await marcarIdeacionFallida({
      ideacionId: ultima.id,
      error: "Hugo dejó de avanzar y se dio por vencida.",
      sinAvanzarDesde: limiteVencimiento(),
    });
    if (!vencida) throw new Error("Hugo ya está trabajando en la idea de este proyecto");
  }
  return { basadaEn: ultima?.perfil ? ultima : null, reintentoDe: reintento ? ultima?.id : undefined };
}

const INDICACION_ALCANCE = "Ponla al día con el alcance que confirmó el equipo y conserva lo demás.";

/** Pide otra versión de la idea con el alcance vigente. Si la de ahora espera revisión, queda con ajustes pedidos. */
export async function idearConAlcance({ proyectoId, autor, hiloId }: { proyectoId: string; autor: string; hiloId: string }): Promise<void> {
  const { basadaEn, reintentoDe } = await prepararIdeacion(proyectoId);
  if (basadaEn?.estado === "esperando_revision") {
    const registrada = await registrarRevisionIdea({ ideacionId: basadaEn.id, aprobada: false, comentario: INDICACION_ALCANCE, revisorId: autor });
    if (!registrada) throw new Error("La idea ya no está esperando revisión.");
  }
  await lanzarIdeacion({ proyectoId, iniciadaPor: autor, indicaciones: INDICACION_ALCANCE, basadaEn, reintentoDe, origen: "equipo", hiloId });
}

/**
 * Lanza la idea que Hugo propuso en un hilo y una persona confirmó. Con
 * `sobreId` rehace esa versión: si sigue en revisión queda con ajustes
 * pedidos, y si ya hay otra más nueva no se lanza. Sin ella es la primera idea.
 */
export async function idearDesdeHilo({
  proyectoId,
  autor,
  indicaciones,
  sobreId,
  hiloId,
  eleccion,
}: {
  proyectoId: string;
  autor: string;
  indicaciones: string | null;
  sobreId: string | null;
  hiloId: string;
  eleccion?: EleccionModelo;
}): Promise<void> {
  const { basadaEn, reintentoDe } = await prepararIdeacion(proyectoId);
  if (sobreId) {
    const paso = pasoDelAjuste(basadaEn ?? undefined, sobreId);
    if (!paso) throw new Error("La idea cambió después de esta propuesta. Pídele a Hugo que la proponga sobre la versión actual.");
    if (paso === "revisar") {
      const registrada = await registrarRevisionIdea({ ideacionId: sobreId, aprobada: false, comentario: indicaciones, revisorId: autor });
      if (!registrada) throw new Error("La idea ya no está esperando revisión.");
    }
  } else if (basadaEn?.estado === "esperando_revision" || basadaEn?.estado === "aprobada") {
    throw new Error("El proyecto ya tiene una idea. Pídele a Hugo el cambio sobre ella.");
  }
  await lanzarIdeacion({ proyectoId, iniciadaPor: autor, indicaciones, basadaEn, reintentoDe, origen: "hilo", hiloId, eleccion });
}
