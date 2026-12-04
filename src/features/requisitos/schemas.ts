import { z } from "zod";
import { FASES } from "@/features/proyectos/fases";
import { MODALIDADES } from "@/features/proyectos/modalidades";
import { OPCIONES } from "@/features/proyectos/opciones-vinculacion";
import { DOCUMENTOS } from "./documentos";

/** Una lista de verificación: modalidad, opción de vinculación y fase. */
export const catalogoSchema = z.object({
  modalidad: z.enum(MODALIDADES),
  opcion: z.enum(OPCIONES),
  fase: z.enum(FASES),
});

/** Lo que se edita de un requisito. El orden y el estado se cambian con sus propias acciones. */
export const requisitoSchema = z.object({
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
});

export type DatosRequisito = z.output<typeof requisitoSchema>;
export type ErroresRequisito = Partial<Record<keyof DatosRequisito, string[]>>;
