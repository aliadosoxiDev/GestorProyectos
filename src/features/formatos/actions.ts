"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { inngest } from "@/inngest/client";
import { formatosSolicitados } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { datosFormatos, formatosDelProyecto } from "./catalogo";
import { listarFormatos } from "./data/listar-formatos";
import { obtenerInsumosFormatos } from "./data/obtener-insumos-formatos";
import { prepararFormatos } from "./data/preparar-formatos";
import { formatosEnProceso } from "./estados";
import { originalesSubidos } from "./server/originales";

/**
 * Vuelve a llenar los formatos del expediente con la última idea aprobada,
 * p. ej. después de elegir la opción de vinculación para que salga la carta.
 * Los deja en pendiente aquí para que la página lo muestre de inmediato. El
 * llenado corre en Inngest.
 */
export async function llenarFormatos(proyectoId: string) {
  await requireUser();
  const id = z.uuid().parse(proyectoId);

  const idea = await obtenerIdeaAprobada(id);
  if (!idea) throw new Error("Primero aprueba la idea del proyecto");
  if (formatosEnProceso(await listarFormatos(id))) throw new Error("Hugo ya está llenando los formatos de este proyecto");

  const insumos = await obtenerInsumosFormatos({ proyectoId: id, ideacionId: idea.id });
  if (!insumos) throw new Error("Proyecto no encontrado");
  const { formatos } = formatosDelProyecto(
    datosFormatos(insumos.proyecto, insumos.perfil),
    insumos.perfil,
    new Set((await originalesSubidos()).keys()),
  );
  await prepararFormatos({ proyectoId: id, ideacionId: idea.id, formatos: formatos.map((f) => f.id) });

  await inngest.send(formatosSolicitados.create({ proyectoId: id, ideacionId: idea.id }));
  refresh();
}
