import { pgEnum } from "drizzle-orm/pg-core";

/** Línea de trabajo. Primera fase: Obras por Impuestos para la Reconstrucción. */
export const modalidad = pgEnum("modalidad", ["oxi_reconstruccion", "oxi_tradicional"]);

export const estadoProyecto = pgEnum("estado_proyecto", [
  "borrador",
  "en_evaluacion",
  "en_formulacion",
  "en_revision",
  "listo",
  "radicado",
  "aprobado",
  "rechazado",
]);

export const estadoEvaluacion = pgEnum("estado_evaluacion", [
  "pendiente",
  "en_curso",
  "esperando_revision",
  "aprobada",
  "rechazada",
  "fallida",
]);

export const veredicto = pgEnum("veredicto", ["cumple", "parcial", "no_cumple", "no_aplica"]);

/** Quién escribió un mensaje del chat. */
export const rolMensaje = pgEnum("rol_mensaje", ["user", "assistant"]);

export type Modalidad = (typeof modalidad.enumValues)[number];
export type EstadoProyecto = (typeof estadoProyecto.enumValues)[number];
export type EstadoEvaluacion = (typeof estadoEvaluacion.enumValues)[number];
export type Veredicto = (typeof veredicto.enumValues)[number];
export type RolMensaje = (typeof rolMensaje.enumValues)[number];
