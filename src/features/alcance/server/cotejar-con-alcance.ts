import "server-only";
import { obtenerAlcance } from "../data/obtener-alcance";
import { cotejarPedido } from "../domain/cotejar-pedido";

/** Revisa un pedido del simulador contra el alcance que confirmó el equipo. */
export const cotejarConAlcance = (proyectoId: string) => async (entregas: Parameters<typeof cotejarPedido>[0], tomadasDelAlcance: boolean) =>
  cotejarPedido(entregas, (await obtenerAlcance(proyectoId))?.activos ?? [], tomadasDelAlcance);
