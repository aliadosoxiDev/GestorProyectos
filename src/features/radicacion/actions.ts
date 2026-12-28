"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { CitaRespaldo } from "@/db/schema/modelos-mga";
import { requireUser } from "@/lib/auth";
import { guardarModeloMga } from "@/features/mga/data/guardar-modelo-mga";
import { obtenerModeloMga } from "@/features/mga/data/obtener-modelo-mga";
import { leerSoporte } from "@/features/mga/data/leer-soporte";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { EVENTO_OXI_R } from "@/features/mga/domain/evento-oxi-r";
import { compacto, municipiosEnCitas } from "@/features/mga/domain/evidencia";
import { municipiosDelProyecto } from "@/features/catalogos/territorios";
import { descripcionAfectacion } from "@/features/mga/schemas";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { guardarPresupuesto } from "@/features/presupuesto/data/guardar-presupuesto";
import { distribucionSchema } from "@/features/presupuesto/schemas";
import { avisarDatosCambiados } from "@/inngest/datos-cambiados";
import { obtenerProyectoOxiR } from "./data/obtener-proyecto-oxi-r";
import { coberturaOxiR } from "./domain/cobertura-oxi-r";
import { declararListo } from "./server/declarar-listo";
import { obtenerEstadoProyecto } from "./data/obtener-estado-proyecto";
import { registrarExcepcion as guardarExcepcion } from "./data/registrar-excepcion";
import { retirarExcepcion as quitarExcepcion } from "./data/retirar-excepcion";
import { excepcionEditableEn } from "./domain/excepciones";
import { registrarObservacion as guardarObservacion } from "./data/registrar-observacion";
import { responderObservacion as guardarRespuesta } from "./data/responder-observacion";
import { fotografiarModeloMga } from "@/features/mga/server/armar-modelo-mga";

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
const citas = z.array(z.object({ versionId: z.uuid(), fragmento: z.string().trim().min(15).max(800) })).min(1);
const acreditar = base.extend({
  sitioId: z.string().min(1),
  // El evento no se recibe: lo fija el régimen.
  afectacion: descripcionAfectacion.omit({ evento: true }).extend({ citas: citas.max(8) }).nullable(),
});
const sustentar = base.extend({ citas: citas.max(30).nullable() });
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

/** Las citas comprobadas contra los documentos vigentes del proyecto, o por qué una no sirve. */
async function verificarCitas(proyectoId: string, pedidas: z.output<typeof citas>): Promise<{ evidencias: CitaRespaldo[] } | { error: string }> {
  const evidencias: CitaRespaldo[] = [];
  for (const { versionId, fragmento } of pedidas) {
    const doc = await leerSoporte(versionId);
    if (!doc || doc.proyectoId !== proyectoId) return { error: "El soporte no está vigente en este proyecto." };
    const literal = compacto(fragmento);
    const tramo = doc.fragmentos.find(t => compacto(t.texto).includes(literal));
    if (!tramo || literal.length < 15) return { error: "No encontramos esa cita en el documento. Copia un fragmento literal más corto de una sola página." };
    evidencias.push({ documentoId: doc.documentoId, documento: doc.documento, versionId, pagina: tramo.pagina, fragmento: literal });
  }
  return { evidencias };
}

/**
 * Una persona adjunta las citas del reporte de la UNGRD o de la certificación
 * de la entidad territorial que nombran los municipios del proyecto, o las retira con `citas` en null. Se pueden
 * adjuntar por partes: el control de radicación dice cuáles faltan.
 */
export async function sustentarTerritorio(input: z.input<typeof sustentar>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const datos = sustentar.safeParse(input);
  if (!datos.success) return { error: "Selecciona el soporte y una cita de entre 15 y 800 caracteres." };
  const { proyectoId, version, citas: pedidas } = datos.data;
  const [fila, proyecto] = await Promise.all([editable(proyectoId, version), obtenerProyectoOxiR(proyectoId)]);
  if (!fila || !proyecto) return conflicto;
  if (!pedidas) fila.modelo.soporteTerritorio = null;
  else {
    const verificadas = await verificarCitas(proyectoId, pedidas);
    if ("error" in verificadas) return verificadas;
    const municipios = municipiosDelProyecto(proyecto);
    if (verificadas.evidencias.some((e) => municipiosEnCitas(municipios, [e]).length === 0)) {
      return { error: "Cada cita debe nombrar al menos un municipio del proyecto." };
    }
    fila.modelo.soporteTerritorio = { ...verificadas, acreditadoPor: usuario.id, acreditadoEn: new Date().toISOString() };
  }
  if (!(await guardarModeloMga({ ...fila, actualizadoPor: usuario.id })).guardado) return conflicto;
  await avisarDatosCambiados(proyectoId);
  refresh();
  return null;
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
    const { citas: pedidas, ...descripcion } = afectacion;
    const verificadas = await verificarCitas(proyectoId, pedidas);
    if ("error" in verificadas) return verificadas;
    sitio.afectacion = { ...descripcion, ...verificadas, evento: EVENTO_OXI_R, acreditadaPor: usuario.id, acreditadaEn: new Date().toISOString() };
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

const registrarExcepcionSchema = z.object({
  proyectoId: z.uuid(),
  requisitoId: z.uuid(),
  motivo: z.string().trim().min(15, "Explica el motivo en al menos 15 caracteres.").max(1000, "El motivo no puede pasar de 1000 caracteres."),
});

/**
 * Una persona registra una excepción interna justificada a un requisito que
 * la admite. Queda con quién y cuándo, y se ve en los controles de radicación.
 */
export async function registrarExcepcion(input: z.input<typeof registrarExcepcionSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const datos = registrarExcepcionSchema.safeParse(input);
  if (!datos.success) return { error: datos.error.issues[0]?.message ?? "Revisa el motivo." };
  const { proyectoId, requisitoId, motivo } = datos.data;
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado || !excepcionEditableEn(estado)) return { error: "Las excepciones se registran antes de declarar el proyecto listo." };
  if (!(await guardarExcepcion({ proyectoId, requisitoId, motivo, usuarioId: usuario.id }))) {
    return { error: "Ese requisito no admite excepción: lo exige la norma." };
  }
  refresh();
  return null;
}

const retirarExcepcionSchema = z.object({ proyectoId: z.uuid(), excepcionId: z.uuid() });

/** Retira una excepción vigente. El requisito vuelve a bloquear si sigue sin cumplir. */
export async function retirarExcepcion(input: z.input<typeof retirarExcepcionSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const { proyectoId, excepcionId } = retirarExcepcionSchema.parse(input);
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado || !excepcionEditableEn(estado)) return { error: "Las excepciones se cambian antes de declarar el proyecto listo." };
  if (!(await quitarExcepcion({ proyectoId, excepcionId, usuarioId: usuario.id }))) return { error: "La excepción ya no estaba vigente. Recarga la página." };
  refresh();
  return null;
}

const fecha = z.iso.date("Usa una fecha válida.");

const registrarObservacionSchema = z
  .object({
    proyectoId: z.uuid(),
    emisor: z.enum(["art", "ministerio", "otra"]),
    entidad: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((v) => v || null),
    texto: z.string().trim().min(10, "Escribe la observación como la dejaron.").max(8000),
    recibidaEl: fecha,
    plazo: fecha.optional().or(z.literal("").transform(() => undefined)).transform((v) => v ?? null),
  })
  .refine((d) => !d.plazo || d.plazo >= d.recibidaEl, { message: "El plazo no puede ser anterior a la fecha en que llegó.", path: ["plazo"] });

/** Registra una observación de la ART o del ministerio a un proyecto radicado. */
export async function registrarObservacion(input: z.input<typeof registrarObservacionSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const datos = registrarObservacionSchema.safeParse(input);
  if (!datos.success) return { error: datos.error.issues[0]?.message ?? "Revisa los datos de la observación." };
  if ((await obtenerEstadoProyecto(datos.data.proyectoId)) !== "radicado") return { error: "Las observaciones se registran en un proyecto radicado." };
  await guardarObservacion({ ...datos.data, usuarioId: usuario.id });
  refresh();
  return null;
}

const responderObservacionSchema = z.object({
  proyectoId: z.uuid(),
  observacionId: z.uuid(),
  respuesta: z.string().trim().min(10, "Escribe la respuesta que se envió.").max(8000),
});

/**
 * Registra la respuesta del equipo a una observación. Toma una foto del
 * modelo MGA con que se respondió, para comparar después con lo radicado.
 */
export async function responderObservacion(input: z.input<typeof responderObservacionSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const datos = responderObservacionSchema.safeParse(input);
  if (!datos.success) return { error: datos.error.issues[0]?.message ?? "Revisa la respuesta." };
  const { proyectoId, observacionId, respuesta } = datos.data;
  if ((await obtenerEstadoProyecto(proyectoId)) !== "radicado") return { error: "Las observaciones se responden en un proyecto radicado." };
  const versionModeloId = await fotografiarModeloMga(proyectoId, "responder_observaciones", usuario.id, "Respuesta a observaciones de la radicación.");
  if (!(await guardarRespuesta({ proyectoId, observacionId, respuesta, versionModeloId, usuarioId: usuario.id }))) {
    return { error: "La observación ya tenía respuesta. Recarga la página." };
  }
  refresh();
  return null;
}
