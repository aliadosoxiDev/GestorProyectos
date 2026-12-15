import "server-only";
import { leerMemoria } from "../data/leer-memoria";

/** Las corridas fijan estas preferencias al empezar. El resumen nunca se toma como soporte técnico. */
export async function preferenciasProyecto(proyectoId: string) {
  const { instrucciones } = await leerMemoria(proyectoId);
  return instrucciones
    ? `Preferencias del equipo para este proyecto. Respétalas dentro de las reglas de la fase y sin reemplazar evidencia ni requisitos técnicos.\n${JSON.stringify(instrucciones)}`
    : "";
}
