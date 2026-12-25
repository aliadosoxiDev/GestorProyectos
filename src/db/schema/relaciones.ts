import { relations } from "drizzle-orm";
import { certificados, planesCertificados } from "./certificados";
import { conversaciones, mensajesChat } from "./conversaciones";
import { documentos, versionesDocumento } from "./documentos";
import { archivosDrive, carpetasDrive } from "./drive";
import { evaluaciones, evaluacionVersiones, resultadosRequisito } from "./evaluaciones";
import { formatosLlenados } from "./formatos";
import { formulaciones } from "./formulaciones";
import { hilos } from "./hilos";
import { mensajesFase } from "./mensajes-fase";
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
  certificados: many(certificados),
  planCertificados: one(planesCertificados),
  presupuesto: one(presupuestos),
  conversaciones: many(conversaciones),
  hilos: many(hilos),
  carpetaDrive: one(carpetasDrive),
}));

export const documentosRelations = relations(documentos, ({ one, many }) => ({
  proyecto: one(proyectos, { fields: [documentos.proyectoId], references: [proyectos.id] }),
  versionActual: one(versionesDocumento, {
    fields: [documentos.versionActualId],
    references: [versionesDocumento.id],
    relationName: "versionActual",
  }),
  versiones: many(versionesDocumento, { relationName: "versiones" }),
  archivoDrive: one(archivosDrive),
}));

export const carpetasDriveRelations = relations(carpetasDrive, ({ one }) => ({
  proyecto: one(proyectos, { fields: [carpetasDrive.proyectoId], references: [proyectos.id] }),
}));

export const archivosDriveRelations = relations(archivosDrive, ({ one }) => ({
  proyecto: one(proyectos, { fields: [archivosDrive.proyectoId], references: [proyectos.id] }),
  documento: one(documentos, { fields: [archivosDrive.documentoId], references: [documentos.id] }),
}));

export const versionesDocumentoRelations = relations(versionesDocumento, ({ one, many }) => ({
  documento: one(documentos, {
    fields: [versionesDocumento.documentoId],
    references: [documentos.id],
    relationName: "versiones",
  }),
  texto: one(textosDocumento),
  evaluaciones: many(evaluacionVersiones),
}));

export const textosDocumentoRelations = relations(textosDocumento, ({ one }) => ({
  version: one(versionesDocumento, { fields: [textosDocumento.versionId], references: [versionesDocumento.id] }),
}));

export const evaluacionesRelations = relations(evaluaciones, ({ one, many }) => ({
  proyecto: one(proyectos, { fields: [evaluaciones.proyectoId], references: [proyectos.id] }),
  resultados: many(resultadosRequisito),
  versiones: many(evaluacionVersiones),
}));

export const evaluacionVersionesRelations = relations(evaluacionVersiones, ({ one }) => ({
  evaluacion: one(evaluaciones, { fields: [evaluacionVersiones.evaluacionId], references: [evaluaciones.id] }),
  version: one(versionesDocumento, { fields: [evaluacionVersiones.versionId], references: [versionesDocumento.id] }),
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
  ideacion: one(ideaciones, { fields: [mensajesFase.ideacionId], references: [ideaciones.id] }),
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

export const certificadosRelations = relations(certificados, ({ one }) => ({
  proyecto: one(proyectos, { fields: [certificados.proyectoId], references: [proyectos.id] }),
  documento: one(documentos, { fields: [certificados.documentoId], references: [documentos.id], relationName: "certificado" }),
}));

export const planesCertificadosRelations = relations(planesCertificados, ({ one }) => ({
  proyecto: one(proyectos, { fields: [planesCertificados.proyectoId], references: [proyectos.id] }),
  anexo: one(documentos, { fields: [planesCertificados.anexoDocumentoId], references: [documentos.id], relationName: "anexoCertificados" }),
}));

export const formatosLlenadosRelations = relations(formatosLlenados, ({ one }) => ({
  proyecto: one(proyectos, { fields: [formatosLlenados.proyectoId], references: [proyectos.id] }),
  documento: one(documentos, { fields: [formatosLlenados.documentoId], references: [documentos.id] }),
}));
