import type { FilaPresupuesto } from "@/db/schema/presupuestos";
import type { FotoArmado } from "@/db/schema/hilos";

/** Lo que reemplaza un armado. El editor humano y las fechas de la fila no se sobrescriben. */
export function fotoArmado(fila: FilaPresupuesto | null | undefined): FotoArmado {
  return {
    presupuesto: fila?.presupuesto ?? null,
    cronograma: fila?.cronograma ?? null,
    estado: fila?.estado ?? "pendiente",
    modelo: fila?.modelo ?? null,
    error: fila?.error ?? null,
    tokensEntrada: fila?.tokensEntrada ?? 0,
    tokensSalida: fila?.tokensSalida ?? 0,
    observaciones: fila?.observaciones ?? [],
    documentosOmitidos: fila?.documentosOmitidos ?? [],
    armandoDesde: fila?.armandoDesde?.toISOString() ?? null,
    finalizadoEn: fila?.finalizadoEn?.toISOString() ?? null,
  };
}
