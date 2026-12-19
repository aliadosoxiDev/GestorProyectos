"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { guardarModeloMga } from "@/features/mga/data/guardar-modelo-mga";
import { obtenerModeloMga } from "@/features/mga/data/obtener-modelo-mga";
import { leerSoporte } from "@/features/mga/data/leer-soporte";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { compacto } from "@/features/mga/domain/evidencia";
import { descripcionAfectacion } from "@/features/mga/schemas";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { guardarPresupuesto } from "@/features/presupuesto/data/guardar-presupuesto";
import { distribucionSchema } from "@/features/presupuesto/schemas";
import { avisarDatosCambiados } from "@/inngest/datos-cambiados";
import { obtenerProyectoOxiR } from "./data/obtener-proyecto-oxi-r";
import { coberturaOxiR } from "./domain/cobertura-oxi-r";
import { declararListo } from "./server/declarar-listo";

const declararListoSchema = z.object({ proyectoId: z.uuid() });

/**
 * Una persona declara el proyecto listo para radicar. Solo desde formulación
 * y si pasa todos los controles de radicación: aprobar el documento técnico
 * ya no basta.
 */
export async function declararListoParaRadicar(input: z.input<typeof declararListoSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const { proyectoId } = declararListoSchema.parse(input);
  const motivo = await declararListo(proyectoId, usuario.id);
  refresh();
  return motivo ? { error: motivo } : null;
}

const base = declararListoSchema.extend({ version: z.number().int().positive() });
const acreditar = base.extend({
  sitioId: z.string().min(1),
  afectacion: descripcionAfectacion.extend({
    citas: z.array(z.object({ versionId: z.uuid(), fragmento: z.string().trim().min(15).max(800) })).min(1).max(8),
  }).nullable(),
});
const distribuir = base.extend({
  versionPresupuesto: z.number().int().positive(), componenteId: z.string(), partidaId: z.string(), distribucion: distribucionSchema,
});
const conflicto = { error: "Los datos cambiaron o el proyecto ya no se puede editar. Recarga la página." };

async function editable(proyectoId: string, version: number) {
  const proyecto = await obtenerProyectoOxiR(proyectoId);
  if (!proyecto || !modeloEditableEn(proyecto.estado)) return null;
  const fila = await obtenerModeloMga(proyectoId);
  return fila?.version === version ? fila : null;
}

export async function acreditarAfectacion(input: z.input<typeof acreditar>) {
  const usuario = await requireUser();
  const datos = acreditar.safeParse(input);
  if (!datos.success) return { error: "Completa el registro y selecciona una cita de entre 15 y 800 caracteres." };
  const { proyectoId, version, sitioId, afectacion } = datos.data;
  const fila = await editable(proyectoId, version);
  const sitio = fila?.modelo.sitios.find(s => s.id === sitioId);
  if (!fila || !sitio) return conflicto;
  if (!afectacion) sitio.afectacion = null;
  else {
    const { citas, ...descripcion } = afectacion;
    const evidencias = [];
    for (const { versionId, fragmento } of citas) {
      const doc = await leerSoporte(versionId);
      if (!doc || doc.proyectoId !== proyectoId) return { error: "El soporte no está vigente en este proyecto." };
      const literal = compacto(fragmento);
      const tramo = doc.fragmentos.find(t => compacto(t.texto).includes(literal));
      if (!tramo || literal.length < 15) return { error: "No encontramos esa cita en el documento. Copia un fragmento literal más corto de una sola página." };
      evidencias.push({ documentoId: doc.documentoId, documento: doc.documento, versionId, pagina: tramo.pagina, fragmento: literal });
    }
    sitio.afectacion = { ...descripcion, evidencias, acreditadaPor: usuario.id, acreditadaEn: new Date().toISOString() };
  }
  if (!(await guardarModeloMga({ ...fila, actualizadoPor: usuario.id })).guardado) return conflicto;
  await avisarDatosCambiados(proyectoId);
  refresh();
  return null;
}

export async function distribuirPartida(input: z.input<typeof distribuir>) {
  const usuario = await requireUser();
  const datos = distribuir.safeParse(input);
  if (!datos.success) return { error: "Usa cantidades positivas y un solo valor por sitio." };
  const { proyectoId, version, versionPresupuesto, componenteId, partidaId, distribucion } = datos.data;
  const fila = await editable(proyectoId, version);
  const actual = await obtenerPresupuesto(proyectoId);
  if (!fila || !actual?.presupuesto || actual.version !== versionPresupuesto) return conflicto;
  const presupuesto = actual.presupuesto;
  const partida = presupuesto.componentes.find(c => c.id === componenteId)?.partidas.find(p => p.id === partidaId);
  if (!partida) return conflicto;
  partida.distribucion = distribucion;
  const resultado = coberturaOxiR(fila.modelo, presupuesto, []).partidas.find(p => p.componenteId === componenteId && p.id === partidaId);
  if (distribucion.length && !resultado?.valida) return { error: "Revisa los sitios del producto y el total de unidades de la partida." };
  const guardado = await guardarPresupuesto({ proyectoId, presupuesto, cronograma: actual.cronograma ?? { actividades: [] },
    version: versionPresupuesto, editadoPor: usuario.id });
  if (!guardado.guardado) return conflicto;
  await avisarDatosCambiados(proyectoId);
  refresh();
  return null;
}
