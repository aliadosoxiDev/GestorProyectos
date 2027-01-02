import "server-only";
import type { MensajeFase } from "@/db/schema";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { listarMensajesProyecto } from "../data/listar-mensajes-proyecto";
import { obtenerContextoFase } from "../data/obtener-contexto-fase";
import { cambiosVigentes, registroEdiciones } from "../domain/edicion";
import { motivoProyectoCerrado, type FaseAgente } from "../domain/fases";
import { contextoProyecto, herramientasProyecto, instruccionesProyecto } from "./agente-proyecto";
import { registroAccion, responderEnFase } from "./conversar-fase";
import type { SalidaIdeacion } from "./turno-ideacion";

/**
 * Contesta un mensaje escrito en Estructuración o después, con el proyecto
 * entero y todas sus herramientas. Devuelve null si el proyecto no existe.
 */
export async function contestarEnEtapa({
  proyectoId,
  fase,
  criterios,
  autor,
  ...turno
}: {
  proyectoId: string;
  hiloId: string;
  /** El mensaje del equipo que Hugo contesta. */
  mensajeId: string;
  fase: FaseAgente;
  /** Lo que se habló en el hilo hasta el mensaje que contesta. */
  historial: { de: MensajeFase["de"]; texto: string }[];
  criterios: string;
  /** Quien escribió el mensaje que Hugo contesta. */
  autor: string | null;
  eleccion: EleccionModelo;
  pantalla: string;
  alEscribir?: (texto: string) => Promise<void>;
  alTrabajar?: (pasos: string[]) => Promise<void>;
  abortSignal?: AbortSignal;
}): Promise<SalidaIdeacion | null> {
  const contexto = await obtenerContextoFase(proyectoId);
  if (!contexto) return null;
  // Hugo tiene todas sus herramientas en cualquier hilo: cada una revisa si su artefacto se puede cambiar.
  const registro = registroAccion();
  const ediciones = registroEdiciones();
  // Lo que Hugo ya cambió desde cualquier hilo del proyecto y nadie deshizo: el dictamen o la evaluación no lo vieron.
  const delProyecto = await listarMensajesProyecto(proyectoId);
  const { texto, respaldo } = await contextoProyecto({
    fase,
    contexto,
    corregidos: contexto.evaluacion ? cambiosVigentes(delProyecto, { evaluacionId: contexto.evaluacion.id }) : [],
    cambiados: contexto.formulacion ? cambiosVigentes(delProyecto, { formulacionId: contexto.formulacion.id }) : [],
  });

  const salida = await responderEnFase({
    ...turno,
    autor,
    fase,
    proyecto: contexto.proyecto,
    instrucciones: instruccionesProyecto(fase),
    contexto: criterios ? `${texto}\n\n${criterios}` : texto,
    herramientas: herramientasProyecto(contexto, registro, ediciones, autor),
    accion: registro.actual,
    huboCambios: () => ediciones.todas().length > 0,
    documentos: contexto.documentos.map((d) => d.nombre),
    respaldo,
    expediente: contexto.documentos,
  });

  // Con el proyecto listo o radicado no se guarda ninguna acción ni cambio, aunque una herramienta lo dejara pasar.
  const abierta = !motivoProyectoCerrado(contexto.proyecto.estado);
  return { ...salida, accion: abierta ? salida.accion : null, edicion: abierta ? ediciones.todas() : [], extra: {} };
}
