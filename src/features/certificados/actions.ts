"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { inngest } from "@/inngest/client";
import { certificadosSolicitados, revisionCertificadosSolicitada } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { agregarCertificado as agregarAlPaquete } from "./data/agregar-certificado";
import { descartarCertificado } from "./data/descartar-certificado";
import { encolarCertificado } from "./data/encolar-certificado";
import { listarCertificados } from "./data/listar-certificados";
import { obtenerProyectoCertificados } from "./data/obtener-proyecto-certificados";
import { prepararCertificados } from "./data/preparar-certificados";
import { ambitoNormalizado, certificadosDelProyecto } from "./domain/catalogo";
import { paqueteEnProceso } from "./domain/estados";
import { agregarCertificadoSchema, certificadoDelProyectoSchema, redactarCertificadosSchema } from "./schemas";

/** El proyecto con los tipos del paquete, si hay. Falla si no existe, no lleva certificados o Hugo ya está trabajando. */
async function proyectoDisponible(proyectoId: string) {
  const proyecto = await obtenerProyectoCertificados(proyectoId);
  if (!proyecto) throw new Error("Proyecto no encontrado");
  const { tipos, motivo } = certificadosDelProyecto(proyecto);
  if (motivo) throw new Error(motivo);
  const paquete = await listarCertificados(proyectoId);
  if (paqueteEnProceso(paquete)) throw new Error("Hugo ya está redactando certificados de este proyecto");
  return { proyecto, tipos, paquete };
}

/**
 * Hugo prepara el paquete del proyecto (anexo y documentos que propone) y
 * redacta todos los documentos. Los deja en cola aquí para que la página los
 * muestre de inmediato. El trabajo corre en Inngest.
 */
export async function redactarCertificados(input: { proyectoId: string; indicaciones?: string }) {
  await requireUser();
  const { proyectoId, indicaciones } = redactarCertificadosSchema.parse(input);
  const { tipos } = await proyectoDisponible(proyectoId);

  await prepararCertificados({ proyectoId, fijos: tipos.filter((t) => !t.propuesto).map((t) => t.id), indicaciones: indicaciones || null });
  await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: true, ids: [] }));
  refresh();
}

/** Vuelve a redactar un documento del paquete con las indicaciones que ya tenía. */
export async function rehacerCertificado(input: { proyectoId: string; certificadoId: string }) {
  await requireUser();
  const { proyectoId, certificadoId } = certificadoDelProyectoSchema.parse(input);
  const { paquete } = await proyectoDisponible(proyectoId);
  if (paquete.desactualizado) throw new Error("Cambió una fuente de la ficha maestra o del anexo. Vuelve a redactar todo.");

  const fila = await encolarCertificado({ proyectoId, id: certificadoId });
  if (!fila) throw new Error("Ese documento no está en el paquete");
  await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: false, ids: [fila.id] }));
  refresh();
}

/** Quita del paquete un documento que propuso Hugo, o lo devuelve. Su Word se queda en el expediente. */
export async function quitarCertificado(input: { proyectoId: string; certificadoId: string; quitar: boolean }) {
  await requireUser();
  const { proyectoId, certificadoId, quitar } = certificadoDelProyectoSchema.extend({ quitar: z.boolean() }).parse(input);
  const { tipos } = await proyectoDisponible(proyectoId);

  const cambio = await descartarCertificado({ proyectoId, id: certificadoId, descartado: quitar, tipos: tipos.filter((t) => t.propuesto).map((t) => t.id) });
  if (!cambio) throw new Error("Ese documento va siempre en el paquete");
  await inngest.send(revisionCertificadosSolicitada.create({ proyectoId }));
  refresh();
}

/** El equipo agrega un documento al paquete (un alcalde, una cotización) y Hugo lo redacta. */
export async function agregarCertificado(input: { proyectoId: string; tipo: string; ambito: string }) {
  await requireUser();
  const { proyectoId, tipo: idTipo, ambito } = agregarCertificadoSchema.parse(input);
  const { proyecto, tipos, paquete } = await proyectoDisponible(proyectoId);
  const tipo = tipos.find((t) => t.id === idTipo && t.propuesto);
  if (!tipo) throw new Error("Ese documento no aplica a este proyecto");

  if (paquete.desactualizado) throw new Error("Cambió una fuente de la ficha maestra o del anexo. Vuelve a redactar todo.");
  const normalizado = tipo.alcance === "municipio" ? ambitoNormalizado(ambito, proyecto.municipios) : ambito;
  if (!normalizado) throw new Error("El municipio no figura en la ficha del proyecto.");
  const fila = await agregarAlPaquete({
    proyectoId,
    tipo: tipo.id,
    ambito: normalizado,
    indicaciones: paquete.plan?.indicaciones ?? null,
  });
  await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: false, ids: [fila.id] }));
  refresh();
}
