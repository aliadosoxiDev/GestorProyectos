import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { EdicionFase, MensajeFase } from "@/db/schema";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { obtenerProyectoCertificados } from "@/features/certificados/data/obtener-proyecto-certificados";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { obtenerContextoConversacionIdea } from "@/features/ideacion/data/obtener-contexto-conversacion-idea";
import { obtenerContextoSinIdea } from "@/features/ideacion/data/obtener-contexto-sin-idea";
import type { CambioPedido } from "@/features/ideacion/domain/edicion";
import { anexarHallazgos } from "@/features/ideacion/domain/hallazgos-hilo";
import { contextoSinIdea, herramientasLecturaExpediente, instruccionesSinIdea } from "@/features/ideacion/server/consultar-sin-idea";
import type { IdeaDelTurno } from "../data/guardar-idea-del-turno";
import { certificadosEnIdeacion } from "./agente-certificados";
import { registroAccion, responderEnFase, type SalidaFase } from "./conversar-fase";
import { propuestaIdeaSchema } from "../schemas";
import { responderSobreIdea } from "./conversar-idea";
import { proponedorDeIdea } from "./proponer-idea";

type Turno = {
  proyectoId: string;
  hiloId: string;
  /** El mensaje del equipo que Hugo contesta. */
  mensajeId: string;
  /** La versión de la idea sobre la que escribió el equipo. Null si todavía no hay una. */
  ideacionId: string | null;
  /** Lo que se habló en el hilo hasta el mensaje que contesta. */
  historial: { de: MensajeFase["de"]; texto: string }[];
  /** Quien escribió el mensaje que Hugo contesta. */
  autor: string | null;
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
function herramientaIdear(proyectoId: string, registro: ReturnType<typeof registroAccion>) {
  const proponer = proponedorDeIdea(proyectoId, registro);
  return {
    proponerIdear: tool({
      description:
        "Propone armar la idea del proyecto: queda una tarjeta que una persona confirma, y entonces el agente ideador investiga, arma el perfil y lo valida. Úsala si el equipo pide idear, o si el expediente ya trae el material y quieren avanzar.",
      inputSchema: propuestaIdeaSchema.extend({
        indicaciones: z
          .string()
          .trim()
          .min(1)
          .max(MAX_INDICACIONES)
          .describe("Lo que necesita el ideador, entendible sin leer el chat: enfoque, territorio, población y los documentos y datos del expediente que debe usar. Breve, de unos 2.500 caracteres: el ideador ya lee la ficha y el expediente, no los repitas."),
      }),
      execute: proponer,
    }),
  };
}

/** El paquete como lo ve la carpeta: en Ideación la modalidad puede salir de la idea en revisión. */
async function paqueteDe(proyectoId: string) {
  const [datos, certificados] = await Promise.all([obtenerProyectoCertificados(proyectoId), listarCertificados(proyectoId)]);
  return { modalidad: datos?.modalidad ?? null, certificados };
}

/**
 * Contesta un mensaje escrito en Ideación en el chat común. Sin idea, Hugo
 * consulta y propone idear. Con una idea, cambia la ficha, la valida o propone
 * rehacerla o aprobarla. En los dos casos puede proponer el paquete de
 * certificados. Devuelve null si el proyecto o la idea ya no existen.
 */
export async function contestarEnIdeacion({ proyectoId, ideacionId, ...turno }: Turno): Promise<SalidaIdeacion | null> {
  const registro = registroAccion();
  const { criterios, ...comunes } = turno;

  if (!ideacionId) {
    const [contexto, { modalidad, certificados: paquete }] = await Promise.all([obtenerContextoSinIdea(proyectoId, turno.hiloId), paqueteDe(proyectoId)]);
    if (!contexto) return null;
    const { proyecto, documentos } = contexto;
    const certificados = certificadosEnIdeacion({ proyecto: { estado: proyecto.estado, modalidad }, documentos, certificados: paquete }, registro);
    const salida = await responderEnFase({
      hiloId: comunes.hiloId,
      mensajeId: comunes.mensajeId,
      historial: comunes.historial,
      autor: comunes.autor,
      eleccion: comunes.eleccion,
      pantalla: comunes.pantalla,
      alEscribir: comunes.alEscribir,
      alTrabajar: comunes.alTrabajar,
      abortSignal: comunes.abortSignal,
      fase: "ideacion",
      proyecto,
      instrucciones: `${instruccionesSinIdea(true)}\n\n${certificados.instrucciones}`,
      contexto: `${await contextoSinIdea(proyecto, documentos, criterios)}\n\n${certificados.seccion}`,
      herramientas: { ...herramientasLecturaExpediente(documentos), ...herramientaIdear(proyectoId, registro), ...certificados.herramientas },
      accion: registro.actual,
      documentos: documentos.map((d) => d.nombre),
      expediente: documentos,
    });
    return { ...salida, edicion: [], extra: {} };
  }

  const [contexto, { modalidad, certificados }] = await Promise.all([obtenerContextoConversacionIdea(ideacionId, turno.hiloId), paqueteDe(proyectoId)]);
  if (!contexto) return null;
  const { ideacion, proyecto, anteriores, documentos, expediente } = contexto;
  const salida = await responderSobreIdea({
    ...comunes,
    criterios,
    proyecto,
    perfil: ideacion.perfil,
    editable: ideacion.estado === "esperando_revision",
    nombreEditable: ideacion.estado === "aprobada" && proyecto.estado === "ideacion",
    validacion: ideacion.validacion,
    perfilValidado: ideacion.perfilValidado,
    calculos: ideacion.calculos,
    investigacion: ideacion.investigacion,
    respuestas: ideacion.respuestas,
    documentos,
    expediente,
    anteriores,
    propuestas: {
      ideacionId,
      registro,
      certificados: certificadosEnIdeacion({ proyecto: { estado: proyecto.estado, modalidad }, documentos: expediente, certificados }, registro),
    },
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
