import "server-only";
import { faseDelProyecto } from "@/features/agentes/domain/fases";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { ideacionEnProceso, sinIdeaPropuesta } from "@/features/ideacion/domain/estados";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { guardarNota } from "../data/guardar-nota";
import { mensajesDeNota } from "../nota";

/** Guarda en el proyecto lo que alguien trabajó en Claude. No cambia la ficha, el presupuesto ni el modelo. */
export async function guardarNotaDeClaude(datos: { proyectoId: string; usuarioId: string; titulo: string; contenido: string }) {
  const estado = await obtenerEstadoProyecto(datos.proyectoId);
  if (!estado) return { error: "El proyecto ya no existe." };
  const fase = faseDelProyecto(estado) ?? "ideacion";
  const ultima = fase === "ideacion" ? await obtenerUltimaIdeacion(datos.proyectoId) : undefined;
  const ideacionId = ultima && !sinIdeaPropuesta(ultima) && !ideacionEnProceso(ultima.estado) ? ultima.id : null;

  const mensajes = mensajesDeNota(datos);
  const resultado = await guardarNota({ proyectoId: datos.proyectoId, usuarioId: datos.usuarioId, fase, ideacionId, ...mensajes });
  return {
    guardada: true,
    ...(resultado === "ya_estaba" && { aviso: "Esta misma nota ya estaba guardada. No se repitió." }),
    chat: mensajes.chat,
    donde: "En la app, dentro del proyecto, en el selector de chats de Hugo. La ve todo el equipo y se puede seguir conversando ahí.",
  };
}
