import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { EdicionFase, MensajeFase } from "@/db/schema";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { obtenerContextoConversacionIdea } from "@/features/ideacion/data/obtener-contexto-conversacion-idea";
import { obtenerContextoSinIdea } from "@/features/ideacion/data/obtener-contexto-sin-idea";
import type { CambioPedido } from "@/features/ideacion/domain/edicion";
import { anexarHallazgos } from "@/features/ideacion/domain/hallazgos-hilo";
import { contextoSinIdea, herramientasLecturaExpediente, instruccionesSinIdea } from "@/features/ideacion/server/consultar-sin-idea";
import type { IdeaDelTurno } from "../data/guardar-idea-del-turno";
import { registroAccion, responderEnFase, type SalidaFase } from "./conversar-fase";
import { responderSobreIdea } from "./conversar-idea";

type Turno = {
  proyectoId: string;
  hiloId: string;
  /** La versión de la idea sobre la que escribió el equipo. Null si todavía no hay una. */
  ideacionId: string | null;
  /** Lo que se habló en el hilo hasta el mensaje que contesta. */
  historial: { de: MensajeFase["de"]; texto: string }[];
  criterios: string;
  eleccion: EleccionModelo;
  pantalla: string;
  alEscribir?: (texto: string) => Promise<void>;
  alEditar?: (cambios: CambioPedido[]) => Promise<void>;
  alTrabajar?: (pasos: string[]) => Promise<void>;
  abortSignal?: AbortSignal;
};

/** Lo que deja un turno de Ideación: lo de cualquier etapa, los datos propios del mensaje y lo que se guarda en la idea. */
export type SalidaIdeacion = Pick<SalidaFase, "texto" | "opciones" | "trabajo" | "accion" | "medicion"> & {
  edicion: EdicionFase[];
  extra: Pick<MensajeFase, "hallazgos" | "validacion">;
  idea?: IdeaDelTurno;
};

/** Holgado frente a los 2.500 que se le piden a Hugo: pasarse rechaza la llamada y gasta un paso, como en `redactarDocumento`. */
const MAX_INDICACIONES = 8000;

/** Propone la primera idea con una tarjeta: el ideador la arma cuando una persona confirma. */
function herramientaIdear(registro: ReturnType<typeof registroAccion>) {
  return {
    proponerIdear: tool({
      description:
        "Propone armar la idea del proyecto: queda una tarjeta que una persona confirma, y entonces el agente ideador investiga, arma el perfil y lo valida. Úsala si el equipo pide idear, o si el expediente ya trae el material y quieren avanzar.",
      inputSchema: z.object({
        indicaciones: z
          .string()
          .trim()
          .min(1)
          .max(MAX_INDICACIONES)
          .describe("Lo que necesita el ideador, entendible sin leer el chat: enfoque, territorio, población y los documentos y datos del expediente que debe usar. Breve, de unos 2.500 caracteres: el ideador ya lee la ficha y el expediente, no los repitas."),
      }),
      execute: async ({ indicaciones }) => registro.anotar({ tipo: "idear", indicaciones }),
    }),
  };
}

/**
 * Contesta un mensaje escrito en Ideación en el chat común. Sin idea, Hugo
 * consulta y propone idear. Con una idea, cambia la ficha, la valida o propone
 * rehacerla o aprobarla. Devuelve null si el proyecto o la idea ya no existen.
 */
export async function contestarEnIdeacion({ proyectoId, ideacionId, ...turno }: Turno): Promise<SalidaIdeacion | null> {
  const registro = registroAccion();
  const { criterios, ...comunes } = turno;

  if (!ideacionId) {
    const contexto = await obtenerContextoSinIdea(proyectoId, turno.hiloId);
    if (!contexto) return null;
    const { proyecto, documentos } = contexto;
    const salida = await responderEnFase({
      hiloId: comunes.hiloId,
      historial: comunes.historial,
      eleccion: comunes.eleccion,
      pantalla: comunes.pantalla,
      alEscribir: comunes.alEscribir,
      alTrabajar: comunes.alTrabajar,
      abortSignal: comunes.abortSignal,
      fase: "ideacion",
      proyecto,
      instrucciones: instruccionesSinIdea(true),
      contexto: await contextoSinIdea(proyecto, documentos, criterios),
      herramientas: { ...herramientasLecturaExpediente(documentos), ...herramientaIdear(registro) },
      accion: registro.actual,
      documentos: documentos.map((d) => d.nombre),
      expediente: documentos,
    });
    return { ...salida, edicion: [], extra: {} };
  }

  const contexto = await obtenerContextoConversacionIdea(ideacionId, turno.hiloId);
  if (!contexto) return null;
  const { ideacion, proyecto, anteriores, documentos, expediente } = contexto;
  const salida = await responderSobreIdea({
    ...comunes,
    criterios,
    proyecto,
    perfil: ideacion.perfil,
    editable: ideacion.estado === "esperando_revision",
    validacion: ideacion.validacion,
    perfilValidado: ideacion.perfilValidado,
    calculos: ideacion.calculos,
    investigacion: ideacion.investigacion,
    respuestas: ideacion.respuestas,
    documentos,
    expediente,
    anteriores,
    propuestas: { ideacionId, registro },
  });

  const { ficha, validacion, perfilValidado, hallazgos } = salida;
  const informe = anexarHallazgos(ideacion.investigacion, hallazgos);
  return {
    ...salida,
    edicion: ficha && ficha.cambios.length > 0 ? [{ tipo: "idea", ideacionId, cambios: ficha.cambios }] : [],
    extra: { ...(hallazgos.length > 0 ? { hallazgos } : {}), ...(validacion ? { validacion } : {}) },
    idea: {
      ideacionId,
      ...(ficha ? { perfil: { base: ideacion.perfil, nuevo: ficha.perfil } } : {}),
      ...(validacion && perfilValidado ? { validacion: { dictamen: validacion.dictamen, perfil: perfilValidado } } : {}),
      ...(informe !== null && informe !== ideacion.investigacion ? { investigacion: informe } : {}),
      ...(salida.calculos ? { calculos: salida.calculos } : {}),
    },
  };
}
