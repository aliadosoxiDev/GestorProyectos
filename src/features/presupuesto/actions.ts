"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { obtenerClasificacion } from "@/features/proyectos/data/obtener-clasificacion";
import { inngest } from "@/inngest/client";
import { presupuestoSolicitado } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { obtenerPresupuesto } from "./data/obtener-presupuesto";

/**
 * Pide a Hugo que arme el presupuesto, o que lo vuelva a armar después de
 * subir una cotización o unos estudios. Corre en Inngest: lo que escribió el
 * equipo se conserva.
 */
export async function armarPresupuesto(proyectoId: string) {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  const proyecto = await obtenerClasificacion(id);
  if (!proyecto) throw new Error("Proyecto no encontrado");
  if (proyecto.estado === "ideacion" || !catalogoDe(proyecto)) {
    throw new Error("El proyecto está en ideación: pásalo a estructuración y completa la clasificación normativa antes de armar el presupuesto.");
  }
  if ((await obtenerPresupuesto(id))?.estado === "armando") {
    throw new Error("Hugo ya está armando el presupuesto de este proyecto.");
  }

  await inngest.send(presupuestoSolicitado.create({ proyectoId: id }));
  refresh();
}
