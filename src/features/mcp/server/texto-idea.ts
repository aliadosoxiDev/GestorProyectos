import "server-only";
import type { IdeaParaLeer } from "@/features/ideacion/data/obtener-idea-para-leer";
import { cambiosEntre } from "@/features/ideacion/domain/dictamen-anterior";
import { estadoPasoIdea } from "@/features/ideacion/domain/estados";
import { textoDecisiones } from "@/features/ideacion/domain/preguntas";
import { textoVeredicto } from "@/features/ideacion/domain/validacion";
import { textoFicha } from "@/features/ideacion/server/ficha";

const ESTADOS: Record<string, string> = {
  esperando_revision: "en revisión, todavía sin aprobar",
  aprobada: "aprobada por el equipo",
  rechazada: "el equipo pidió ajustes",
};

/** La idea como la lee Claude: la ficha del proyecto, el perfil, el dictamen y la investigación, con lo mismo que ve Hugo. */
export function textoIdea({ proyecto, ultima, propuesta, aprobada }: IdeaParaLeer): string {
  const otraEnCurso = ultima && ultima.id !== propuesta?.id ? ultima : null;
  const preguntas = otraEnCurso?.estado === "esperando_respuestas" ? otraEnCurso.preguntas : null;
  const estado = [
    propuesta
      ? `Estado de la idea: ${ESTADOS[propuesta.estado] ?? propuesta.estado}.`
      : "Este proyecto todavía no tiene una idea propuesta. Solo está la ficha con lo que escribió el equipo.",
    otraEnCurso && `La ideación más reciente no ha dejado una versión: ${estadoPasoIdea(otraEnCurso).detalle}.${propuesta ? " Lo de abajo es la versión anterior." : ""}`,
    propuesta && aprobada && aprobada.id !== propuesta.id && `Hay una versión anterior aprobada, "${aprobada.perfil?.nombre}": es la que usan el presupuesto, el modelo MGA y los documentos.`,
    propuesta?.comentarioRevision && `Comentario del equipo al revisarla: ${propuesta.comentarioRevision}`,
  ];

  const validacion = propuesta?.validacion;
  const cambios = propuesta?.perfil && propuesta.perfilValidado ? cambiosEntre(propuesta.perfilValidado, propuesta.perfil) : [];
  return [
    estado.filter(Boolean).join("\n"),
    textoFicha(proyecto),
    preguntas?.length ? `=== PREGUNTAS DE HUGO SIN RESPONDER ===\n${JSON.stringify(preguntas, null, 2)}` : "",
    propuesta ? textoDecisiones(propuesta.respuestas) : "",
    propuesta ? `=== PERFIL DE LA IDEA ===\nLas citas [n] son la posición, desde 1, en "fuentes".\n${JSON.stringify(propuesta.perfil, null, 2)}` : "",
    validacion ? `=== DICTAMEN DEL VALIDADOR ===\n${textoVeredicto(validacion)}\n${JSON.stringify(validacion, null, 2)}` : "",
    validacion && cambios.length > 0 ? `=== QUÉ CAMBIÓ EN LA IDEA DESPUÉS DE ESE DICTAMEN ===\n${cambios.join("\n")}` : "",
    propuesta?.investigacion ? `=== INVESTIGACIÓN EN INTERNET ===\n${propuesta.investigacion}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
