import type { FaseProyecto, FilaPresupuesto, OpcionVinculacion } from "@/db/schema";
import { alertasPresupuesto } from "@/features/presupuesto/domain/alertas";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { pesos } from "@/features/presupuesto/domain/pesos";

/** Cómo se ve el paso de presupuesto y cronograma en la ruta de Estructuración. */
export type EstadoPasoPresupuesto = { estado: "hecho" | "actual" | "pendiente" | "alerta"; detalle: string };

type Vista = {
  fila: Pick<FilaPresupuesto, "estado" | "presupuesto" | "cronograma"> | null;
  costoEstimado: string | null;
};

/**
 * Armando o fallido se dice tal cual. Con presupuesto, las alertas altas
 * (cifras que faltan o reglas del anexo) lo dejan en alerta, y si no hay,
 * el paso queda hecho con el total.
 */
export function estadoPasoPresupuesto(
  { fila, costoEstimado }: Vista,
  proyecto: { opcion: OpcionVinculacion | null; fase: FaseProyecto | null },
): EstadoPasoPresupuesto {
  if (fila?.estado === "armando") return { estado: "actual", detalle: "Hugo lo está armando" };
  if (fila?.estado === "fallido") return { estado: "alerta", detalle: "Falló, vuelve a armarlo" };
  if (!fila?.presupuesto) return { estado: "actual", detalle: "Listo para armar" };

  const total = calcularPresupuesto(fila.presupuesto).total;
  const alertas =
    proyecto.opcion && proyecto.fase
      ? alertasPresupuesto({ presupuesto: fila.presupuesto, cronograma: fila.cronograma, opcion: proyecto.opcion, fase: proyecto.fase, costoEstimado })
      : [];
  const altas = alertas.filter((a) => a.severidad === "alta").length;
  if (altas > 0) return { estado: "alerta", detalle: altas === 1 ? "1 pendiente" : `${altas} pendientes` };
  return { estado: "hecho", detalle: pesos(total) };
}
