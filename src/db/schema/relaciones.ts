import { relations } from "drizzle-orm";
import { conversaciones, mensajesChat } from "./conversaciones";
import { documentos } from "./documentos";
import { evaluaciones, resultadosRequisito } from "./evaluaciones";
import { formatosLlenados } from "./formatos";
import { formulaciones } from "./formulaciones";
import { hilos, mensajesFase } from "./hilos";
import { mensajesHilo } from "./mensajes-hilo";
import { ideaciones } from "./ideaciones";
import { presupuestos } from "./presupuestos";
import { proyectos } from "./proyectos";
import { requisitos } from "./requisitos";
import { textosDocumento } from "./textos-documento";

/**
 * Todas las relaciones en un solo archivo: declararlas junto a cada tabla
 * crearía imports circulares entre los archivos del esquema.
 */

export const proyectosRelations = relations(proyectos, ({ one, many }) => ({
  documentos: many(documentos),
  evaluaciones: many(evaluaciones),
  ideaciones: many(ideaciones),
  formulaciones: many(formulaciones),
  formatos: many(formatosLlenados),
  presupuesto: one(presupuestos),
  conversaciones: many(conversaciones),
  hilos: many(hilos),
}));

export const documentosRelations = relations(documentos, ({ one }) => ({
  proyecto: one(proyectos, { fields: [documentos.proyectoId], references: [proyectos.id] }),
  texto: one(textosDocumento),
}));

export const textosDocumentoRelations = relations(textosDocumento, ({ one }) => ({
  documento: one(documentos, { fields: [textosDocumento.documentoId], references: [documentos.id] }),
}));

export const evaluacionesRelations = relations(evaluaciones, ({ one, many }) => ({
  proyecto: one(proyectos, { fields: [evaluaciones.proyectoId], references: [proyectos.id] }),
  resultados: many(resultadosRequisito),
}));

export const ideacionesRelations = relations(ideaciones, ({ one, many }) => ({
  proyecto: one(proyectos, { fields: [ideaciones.proyectoId], references: [proyectos.id] }),
  mensajes: many(mensajesHilo),
}));

export const hilosRelations = relations(hilos, ({ one, many }) => ({
  proyecto: one(proyectos, { fields: [hilos.proyectoId], references: [proyectos.id] }),
  mensajes: many(mensajesHilo),
  mensajesFase: many(mensajesFase),
}));

export const mensajesFaseRelations = relations(mensajesFase, ({ one }) => ({
  hilo: one(hilos, { fields: [mensajesFase.hiloId], references: [hilos.id] }),
}));

export const mensajesHiloRelations = relations(mensajesHilo, ({ one }) => ({
  hilo: one(hilos, { fields: [mensajesHilo.hiloId], references: [hilos.id] }),
  ideacion: one(ideaciones, { fields: [mensajesHilo.ideacionId], references: [ideaciones.id] }),
}));

export const presupuestosRelations = relations(presupuestos, ({ one }) => ({
  proyecto: one(proyectos, { fields: [presupuestos.proyectoId], references: [proyectos.id] }),
}));

export const formulacionesRelations = relations(formulaciones, ({ one }) => ({
  proyecto: one(proyectos, { fields: [formulaciones.proyectoId], references: [proyectos.id] }),
}));

export const resultadosRequisitoRelations = relations(resultadosRequisito, ({ one }) => ({
  evaluacion: one(evaluaciones, {
    fields: [resultadosRequisito.evaluacionId],
    references: [evaluaciones.id],
  }),
  requisito: one(requisitos, { fields: [resultadosRequisito.requisitoId], references: [requisitos.id] }),
}));

export const requisitosRelations = relations(requisitos, ({ many }) => ({
  resultados: many(resultadosRequisito),
}));

export const conversacionesRelations = relations(conversaciones, ({ one, many }) => ({
  proyecto: one(proyectos, { fields: [conversaciones.proyectoId], references: [proyectos.id] }),
  mensajes: many(mensajesChat),
}));

export const mensajesChatRelations = relations(mensajesChat, ({ one }) => ({
  conversacion: one(conversaciones, { fields: [mensajesChat.conversacionId], references: [conversaciones.id] }),
}));

export const formatosLlenadosRelations = relations(formatosLlenados, ({ one }) => ({
  proyecto: one(proyectos, { fields: [formatosLlenados.proyectoId], references: [proyectos.id] }),
  documento: one(documentos, { fields: [formatosLlenados.documentoId], references: [documentos.id] }),
}));
