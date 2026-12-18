"use server";

import { refresh } from "next/cache";
import { inngest } from "@/inngest/client";
import { certificadosSolicitados } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { listarCertificados } from "./data/listar-certificados";
import { obtenerProyectoCertificados } from "./data/obtener-proyecto-certificados";
import { prepararCertificados } from "./data/preparar-certificados";
import { certificadosDelProyecto } from "./domain/catalogo";
import { certificadosEnProceso } from "./domain/estados";
import { redactarCertificadosSchema } from "./schemas";

/**
 * Hugo redacta con el expediente los certificados de la entidad territorial:
 * todos los del proyecto o los que se piden. Los deja en cola aquí para que
 * la página los muestre de inmediato. La redacción corre en Inngest.
 */
export async function redactarCertificados(input: { proyectoId: string; tipos?: string[]; indicaciones?: string }) {
  await requireUser();
  const { proyectoId, tipos, indicaciones } = redactarCertificadosSchema.parse(input);

  const proyecto = await obtenerProyectoCertificados(proyectoId);
  if (!proyecto) throw new Error("Proyecto no encontrado");
  const { tipos: delProyecto, motivo } = certificadosDelProyecto(proyecto);
  if (motivo) throw new Error(motivo);
  if (certificadosEnProceso(await listarCertificados(proyectoId))) throw new Error("Hugo ya está redactando certificados de este proyecto");

  const elegidos = tipos.length ? delProyecto.filter((t) => tipos.includes(t.id)) : delProyecto;
  if (elegidos.length === 0) throw new Error("Ese certificado no aplica a este proyecto");
  const ids = elegidos.map((t) => t.id);

  await prepararCertificados({ proyectoId, tipos: ids, indicaciones: indicaciones || null });
  await inngest.send(certificadosSolicitados.create({ proyectoId, tipos: ids }));
  refresh();
}
