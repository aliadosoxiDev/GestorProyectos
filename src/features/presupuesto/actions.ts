"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { obtenerClasificacion } from "@/features/proyectos/data/obtener-clasificacion";
import { inngest } from "@/inngest/client";
import { presupuestoSolicitado } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { guardarPresupuesto } from "./data/guardar-presupuesto";
import { marcarFallido } from "./data/marcar-fallido";
import { obtenerPresupuesto } from "./data/obtener-presupuesto";
import { solicitarArmado } from "./data/solicitar-armado";
import { aplicarEdicion, edicionCifraSchema } from "./edicion";
import { hoyEnColombia } from "./fecha";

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
  // Queda en armando antes de pedirlo: la página lo muestra al refrescar y un segundo clic no encola otra corrida.
  if (!(await solicitarArmado(id))) {
    throw new Error("Hugo ya está armando el presupuesto de este proyecto.");
  }
  try {
    await inngest.send(presupuestoSolicitado.create({ proyectoId: id }));
  } catch (err) {
    await marcarFallido({ proyectoId: id, error: "No se pudo pedir a Hugo que lo arme." });
    throw err;
  } finally {
    refresh();
  }
}

/** Veces que se vuelve a leer si alguien guardó en el medio (otra persona o Hugo). */
const INTENTOS_EDICION = 3;

const editarPresupuestoSchema = z.object({ proyectoId: z.uuid(), edicion: edicionCifraSchema });

/**
 * El equipo cambia el presupuesto: una cifra, el IVA o un ítem. Se aplica sobre lo último que
 * hay guardado y queda como del equipo, con su nombre y la fecha.
 */
export async function editarPresupuesto(input: z.input<typeof editarPresupuestoSchema>) {
  const usuario = await requireUser();
  const { proyectoId, edicion } = editarPresupuestoSchema.parse(input);
  const fuente = { origen: "equipo" as const, referencia: usuario.nombre, fecha: hoyEnColombia() };

  for (let intento = 0; intento < INTENTOS_EDICION; intento++) {
    const fila = await obtenerPresupuesto(proyectoId);
    if (!fila?.presupuesto) throw new Error("El proyecto todavía no tiene presupuesto.");
    const presupuesto = aplicarEdicion(fila.presupuesto, edicion, fuente);
    if (!presupuesto) throw new Error("Lo que quieres cambiar ya no está en el presupuesto. Recarga la página.");
    const guardado = await guardarPresupuesto({
      proyectoId,
      presupuesto,
      cronograma: fila.cronograma ?? { actividades: [] },
      version: fila.version,
      editadoPor: usuario.id,
    });
    if (guardado.guardado) {
      refresh();
      return;
    }
  }
  throw new Error("El presupuesto cambió mientras guardabas. Intenta de nuevo.");
}
