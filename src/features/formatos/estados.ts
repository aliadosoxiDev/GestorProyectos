import type { FormatoLlenado } from "@/db/schema";
import type { PasoConEstado } from "@/features/ideacion/estados";

/** Más que esto sin avanzar es un llenado que se cayó (p. ej. Inngest no estaba corriendo): se puede volver a lanzar. */
const VIGENCIA_MS = 20 * 60_000;

/** Si Hugo sigue llenando alguno de los formatos. */
export function formatosEnProceso(formatos: Pick<FormatoLlenado, "estado" | "updatedAt">[], ahora = Date.now()) {
  return formatos.some((f) => (f.estado === "pendiente" || f.estado === "llenando") && ahora - f.updatedAt.getTime() < VIGENCIA_MS);
}

/** Estado del paso de formatos: espera la idea aprobada y luego sigue el llenado de Hugo. */
export function estadoPasoFormatos(
  ideaAprobada: boolean,
  formatos: Pick<FormatoLlenado, "estado" | "pendientes" | "updatedAt">[],
  ahora = Date.now(),
): PasoConEstado {
  if (!ideaAprobada) return { estado: "pendiente", detalle: "Al aprobar la idea" };
  if (formatos.length === 0) return { estado: "actual", detalle: "Pendiente de generar" };
  if (formatosEnProceso(formatos, ahora)) return { estado: "actual", detalle: "Hugo está llenando" };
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
