import type { FormatoLlenado } from "@/db/schema";
import type { PasoConEstado } from "@/features/ideacion/domain/estados";

/** Más que esto sin avanzar es un llenado que se cayó (p. ej. Inngest no estaba corriendo): se puede volver a lanzar. */
const VIGENCIA_MS = 20 * 60_000;

/** Ventana breve tras aprobar una idea mientras el worker prepara las filas iniciales si aún no existen. */
const ARRANQUE_MS = 2 * 60_000;

/** Si Hugo sigue llenando alguno de los formatos. */
export function formatosEnProceso(formatos: Pick<FormatoLlenado, "estado" | "updatedAt">[], ahora = Date.now()) {
  return formatos.some((f) => (f.estado === "pendiente" || f.estado === "llenando") && ahora - f.updatedAt.getTime() < VIGENCIA_MS);
}

/**
 * Si la idea se acaba de aprobar y aún no aparecen en la tabla las filas de esa
 * versión (por ejemplo cuando el evento de Inngest va en vuelo).
 */
export function formatosArrancando(
  ideaAprobada: { id: string; revisadaEn: Date | null } | null | undefined,
  formatos: Pick<FormatoLlenado, "ideacionId">[],
  ahora = Date.now(),
) {
  if (!ideaAprobada?.revisadaEn) return false;
  const edad = ahora - ideaAprobada.revisadaEn.getTime();
  if (edad < 0 || edad >= ARRANQUE_MS) return false;
  return !formatos.some((f) => f.ideacionId === ideaAprobada.id);
}

/** Estado del paso de formatos: espera la idea aprobada y luego sigue el llenado de Hugo. */
export function estadoPasoFormatos(
  ideaAprobada: boolean,
  formatos: Pick<FormatoLlenado, "estado" | "pendientes" | "updatedAt">[],
  ahora = Date.now(),
  arrancando = false,
  /** Si en la etapa actual hay formatos por llenar. */
  porLlenar = true,
): PasoConEstado {
  if (!ideaAprobada) return { estado: "pendiente", detalle: "Al aprobar la idea" };
  if (arrancando || formatosEnProceso(formatos, ahora)) return { estado: "actual", detalle: "Hugo está llenando" };
  if (formatos.length === 0 && !porLlenar) return { estado: "pendiente", detalle: "Más adelante" };
  if (formatos.length === 0) return { estado: "actual", detalle: "Pendiente de generar" };
  const listos = formatos.filter((f) => f.estado === "listo").length;
  const completos = formatos.filter((f) => f.estado === "listo" && f.pendientes.length === 0).length;
  if (listos === formatos.length) {
    return {
      estado: "hecho",
      detalle: completos === formatos.length ? `${completos} completos` : `${listos} en el expediente`,
    };
  }
  return { estado: "alerta", detalle: "Revisa los formatos" };
}
