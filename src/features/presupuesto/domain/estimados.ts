import type { FuenteCifra, Presupuesto } from "@/db/schema";

/**
 * Las cifras que Hugo estimó a pedido del equipo y nadie ha confirmado,
 * dichas para el equipo ("Precio de Estudio de suelos"). Mientras haya una,
 * el proyecto no pasa a Formulación ni sale el certificado de precios: el
 * total va a la carta de presentación y a la ART.
 */
export function cifrasEstimadas(presupuesto: Presupuesto): string[] {
  const estimada = (f: FuenteCifra | null | undefined) => f?.origen === "estimado";
  const cifras: string[] = [];
  for (const c of presupuesto.componentes) {
    for (const p of c.partidas) {
      if (estimada(p.fuentePrecio) && p.valorUnitario !== null) cifras.push(`Precio de ${p.concepto}`);
      if (estimada(p.fuenteCantidad) && p.cantidad !== null) cifras.push(`Cantidad de ${p.concepto}`);
    }
  }
  if (estimada(presupuesto.aiu?.fuente)) cifras.push("Porcentajes del AIU de la obra");
  for (const [nombre, equipo] of [
    ["gerencia", presupuesto.gerencia],
    ["interventoría", presupuesto.interventoria],
  ] as const) {
    if (!equipo) continue;
    for (const i of equipo.integrantes) if (estimada(i.fuente)) cifras.push(`${i.rol} de ${nombre}`);
    if (estimada(equipo.fuente)) cifras.push(`Factor y porcentajes de ${nombre}`);
  }
  if (estimada(presupuesto.polizas?.fuente) && presupuesto.polizas?.valor != null) cifras.push("Pólizas");
  if (estimada(presupuesto.encargoFiduciario?.fuente)) cifras.push("Encargo fiduciario");
  return cifras;
}

/** Lo que se le pide a Hugo cuando las cifras estimadas bloquean algo: él no las confirma, explica de dónde salen. */
export const PEDIDO_ESTIMADOS = "¿De dónde sale cada cifra estimada del presupuesto y cuáles puedo confirmar?";

/** El motivo para no seguir con cifras estimadas, o null si no hay. */
export function motivoPorEstimados(presupuesto: Presupuesto | null | undefined, para: string): string | null {
  const cifras = presupuesto ? cifrasEstimadas(presupuesto) : [];
  if (cifras.length === 0) return null;
  const n = cifras.length;
  return `El presupuesto tiene ${n === 1 ? "una cifra estimada" : `${n} cifras estimadas`} por Hugo sin confirmar (${cifras.slice(0, 3).join(", ")}${n > 3 ? " y otras" : ""}). Confírmalas o cámbialas en la tabla antes de ${para}.`;
}
