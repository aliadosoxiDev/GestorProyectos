import "server-only";
import { inngest } from "@/inngest/client";
import { certificadosSolicitados } from "@/inngest/events";
import { listarCertificados } from "../data/listar-certificados";
import { obtenerProyectoCertificados } from "../data/obtener-proyecto-certificados";
import { prepararCertificados } from "../data/preparar-certificados";
import { motivoParaNoPreparar } from "../domain/preparar";

/**
 * Pide a Hugo que prepare el anexo y la propuesta del paquete. No redacta
 * nada: el equipo confirma los documentos en la carpeta Certificados. Lo usan
 * el botón de la carpeta y la tarjeta del chat. `rehacer` reemplaza una
 * propuesta que sigue vigente.
 */
export async function lanzarPropuestaCertificados({ proyectoId, indicaciones, rehacer }: { proyectoId: string; indicaciones: string | null; rehacer: boolean }) {
  const [proyecto, paquete] = await Promise.all([obtenerProyectoCertificados(proyectoId), listarCertificados(proyectoId)]);
  if (!proyecto) throw new Error("Proyecto no encontrado");
  const motivo = motivoParaNoPreparar({ modalidad: proyecto.modalidad, paquete, rehacer });
  if (motivo) throw new Error(motivo);
  await prepararCertificados({ proyectoId, soloPlan: true, fijos: [], indicaciones });
  await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: true, ids: [] }));
}
