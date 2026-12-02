import { relations } from "drizzle-orm";
import { documentos } from "./documentos";
import { evaluaciones, resultadosRequisito } from "./evaluaciones";
import { proyectos } from "./proyectos";
import { requisitos } from "./requisitos";

/**
 * Todas las relaciones en un solo archivo: declararlas junto a cada tabla
 * crearía imports circulares entre los archivos del esquema.
 */

export const proyectosRelations = relations(proyectos, ({ many }) => ({
  documentos: many(documentos),
  evaluaciones: many(evaluaciones),
}));

export const documentosRelations = relations(documentos, ({ one }) => ({
  proyecto: one(proyectos, { fields: [documentos.proyectoId], references: [proyectos.id] }),
}));

export const evaluacionesRelations = relations(evaluaciones, ({ one, many }) => ({
  proyecto: one(proyectos, { fields: [evaluaciones.proyectoId], references: [proyectos.id] }),
  resultados: many(resultadosRequisito),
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
