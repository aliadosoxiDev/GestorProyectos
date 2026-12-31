import type { EstadoProyecto } from "@/db/schema";
import { columnaDe } from "./estados";

export type DatoTarjeta = "lugar" | "hugo" | "plazo" | "requisitos" | "documentos" | "codigo" | "actualizado";

/** Más datos convierten la tarjeta en ficha: el resto se ve al abrir el proyecto. */
export const MAX_DATOS = 3;

/** Lo que más pesa para decidir en cada etapa, en orden. Se muestran los primeros que el proyecto tenga. */
const POR_COLUMNA: Record<string, readonly DatoTarjeta[]> = {
  ideacion: ["lugar", "hugo", "documentos", "actualizado"],
  estructuracion: ["lugar", "hugo", "requisitos", "codigo", "documentos", "actualizado"],
  formulacion: ["lugar", "hugo", "requisitos", "codigo", "actualizado"],
  listo: ["lugar", "hugo", "codigo"],
  radicado: ["lugar", "plazo", "hugo", "codigo"],
  aprobado: ["lugar", "hugo", "codigo"],
  rechazado: ["lugar", "hugo", "codigo"],
};

/** Qué datos lleva la tarjeta del tablero según la etapa, además del nombre y de lo que espera al equipo. */
export const datosDeTarjeta = (estado: EstadoProyecto, tiene: Record<DatoTarjeta, boolean>): DatoTarjeta[] =>
  POR_COLUMNA[columnaDe(estado).id].filter((dato) => tiene[dato]).slice(0, MAX_DATOS);
