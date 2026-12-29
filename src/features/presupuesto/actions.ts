"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { avisarDatosCambiados } from "@/inngest/datos-cambiados";
import { requireUser } from "@/lib/auth";
import { YA_NO_CORRE } from "@/lib/detencion";
import { guardarPresupuesto } from "./data/guardar-presupuesto";
import { obtenerPresupuesto } from "./data/obtener-presupuesto";
import { aplicarEdicion, edicionCifraSchema } from "./domain/edicion";
import { hoyEnColombia } from "./domain/fecha";
import { detenerArmadoDe, lanzarArmado } from "./server/lanzar-armado";

/**
 * Pide a Hugo que arme el presupuesto, o que lo vuelva a armar después de
 * subir una cotización o unos estudios. Corre en Inngest: lo que escribió el
 * equipo se conserva.
 */
export async function armarPresupuesto(proyectoId: string) {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  try {
    await lanzarArmado(id);
  } finally {
    refresh();
  }
}

/** Detiene a Hugo mientras arma el presupuesto: lo que había antes y lo que corrigió el equipo sigue igual. */
export async function detenerArmado(proyectoId: string) {
  await requireUser();
  const detenido = await detenerArmadoDe(z.uuid().parse(proyectoId));
  refresh();
  return detenido ? undefined : { error: YA_NO_CORRE };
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
  const fuente = { origen: "equipo" as const, referencia: usuario.nombre, fecha: hoyEnColombia(), en: new Date().toISOString() };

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
      await avisarDatosCambiados(proyectoId);
      refresh();
      return;
    }
  }
  throw new Error("El presupuesto cambió mientras guardabas. Intenta de nuevo.");
}
