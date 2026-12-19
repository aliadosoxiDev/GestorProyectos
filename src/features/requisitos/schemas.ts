import { z } from "zod";
import { FASES } from "@/features/catalogos/fases";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { OPCIONES } from "@/features/catalogos/opciones-vinculacion";
import { TIPOLOGIAS_IDS } from "@/features/catalogos/tipologias";
import { DOCUMENTOS } from "./domain/documentos";
import { ETAPAS_REQUISITO, VERIFICACIONES } from "@/features/catalogos/exigencia-requisitos";

/** Una lista de verificación: modalidad, opción de vinculación y fase. */
export const catalogoSchema = z.object({
  modalidad: z.enum(MODALIDADES),
  opcion: z.enum(OPCIONES),
  fase: z.enum(FASES),
});

/** Una comprobación como se escribe en el formulario. El id lo pone `requisitoSchema`. */
const comprobacionSchema = z.object({
  pregunta: z.string().trim().min(5, "Escribe la pregunta").max(600),
  fuente: z.string().trim().min(3, "Escribe dónde lo exige la norma").max(300),
  condicion: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => v || null),
  /** Vacío: aplica a todas las tipologías. */
  tipologias: z.array(z.enum(TIPOLOGIAS_IDS)).max(TIPOLOGIAS_IDS.length).default([]),
});

/** Lo que se edita de un requisito. El orden y el estado se cambian con sus propias acciones. */
export const requisitoSchema = z
  .object({
    codigo: z
      .string()
      .trim()
      .toUpperCase()
      .min(1, "Escribe el código")
      .max(30)
      .regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/, "Usa letras, números y guiones, por ejemplo OXIR-04A"),
    nombre: z.string().trim().min(3, "Mínimo 3 caracteres").max(300),
    descripcion: z.string().trim().min(3, "Mínimo 3 caracteres").max(4000),
    categoria: z.string().trim().min(2, "Escribe la categoría").max(120),
    documento: z.enum(DOCUMENTOS, "Elige el documento en que se verifica"),
    responsable: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((v) => v || null),
    obligatorio: z.boolean(),
    /** Etapa desde la que se exige en un proyecto propio. Antes, lo que falta queda pendiente. */
    exigibleDesde: z.enum(ETAPAS_REQUISITO, "Elige desde qué etapa se exige"),
    verificaCon: z.enum(VERIFICACIONES, "Elige cómo se verifica"),
    /** Admite una excepción interna al declarar el proyecto listo. Lo obligatorio por la norma, no. */
    exceptuable: z.boolean(),
    /** Las preguntas en que se parte el requisito (ver `features/evaluaciones/domain/comprobaciones.ts`). */
    comprobaciones: z.array(comprobacionSchema).max(40).default([]),
  })
  // El id sigue al código y a la posición: las evaluaciones guardan su propia copia de la pregunta.
  .transform((r) => ({
    ...r,
    comprobaciones: r.comprobaciones.map((c, i) => ({ id: `${r.codigo}.${i + 1}`, ...c })),
  }));

export type DatosRequisito = z.output<typeof requisitoSchema>;
export type ErroresRequisito = Partial<Record<keyof DatosRequisito, string[]>>;
