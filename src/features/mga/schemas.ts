import { z } from "zod";
import type { ModeloMga } from "@/db/schema/modelos-mga";

const citaSchema = z.object({
  documentoId: z.string(),
  versionId: z.string(),
  documento: z.string(),
  pagina: z.number().int().nullable(),
  fragmento: z.string(),
});

const textoAfectacion = z.string().trim().min(1).max(2000);
export const descripcionAfectacion = z.object({
  estadoPrevio: textoAfectacion, evento: textoAfectacion, dano: textoAfectacion,
  registro: textoAfectacion, intervencion: textoAfectacion, relacion: textoAfectacion,
});

const respaldoSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("con_fuente"), cita: citaSchema }),
  z.object({ tipo: z.literal("confirmado"), por: z.string(), cita: citaSchema.nullable() }),
  z.object({ tipo: z.literal("sin_respaldo"), nota: z.string().nullable() }),
]);

const dato = <T extends z.ZodType>(valor: T) =>
  z.object({ valor: valor.nullable(), respaldo: respaldoSchema, actualizadoPor: z.string().nullable(), actualizadoEn: z.string() });

const nodoSchema = z.object({ id: z.string(), texto: z.string(), padreId: z.string().nullable() });

/**
 * El modelo MGA tal como se guarda. Se valida antes de cada guardado, junto con
 * `revisarReferencias`: lo que no cumple no llega a la base.
 */
export const modeloMgaSchema = z.object({
  identificacion: z.object({
    alineacion: z.array(
      z.object({
        id: z.string(),
        instrumento: z.enum(["pnd", "departamental", "municipal", "sectorial", "reconstruccion"]),
        programa: z.string(),
        meta: z.string().nullable(),
      }),
    ),
    problema: z.object({
      enunciado: z.string(),
      magnitud: dato(z.object({ cantidad: z.number(), unidad: z.string(), anio: z.number().int() })),
    }),
    causas: z.array(nodoSchema),
    efectos: z.array(nodoSchema),
    participantes: z.array(
      z.object({
        id: z.string(),
        actor: z.string(),
        entidad: z.string(),
        posicion: z.enum(["cooperante", "beneficiario", "oponente", "perjudicado"]),
        interes: z.string(),
        contribucion: z.string(),
      }),
    ),
    poblacion: z.object({
      descripcion: z.string(),
      afectada: dato(z.number().nonnegative()),
      objetivo: dato(z.number().nonnegative()),
      caracteristicas: z.array(z.object({ id: z.string(), categoria: z.string(), valor: dato(z.number().nonnegative()) })),
    }),
    objetivoGeneral: z.string(),
    objetivosEspecificos: z.array(z.object({ id: z.string(), texto: z.string(), causaIds: z.array(z.string()) })),
  }),
  sitios: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      codigoOficial: z.string().nullable(),
      municipio: z.string(),
      coordenadas: z.tuple([z.number(), z.number()]).nullable(),
      afectacion: descripcionAfectacion.extend({
        evidencias: z.array(citaSchema).min(1), acreditadaPor: z.string(), acreditadaEn: z.string(),
      }).nullable().optional(),
      beneficiarios: dato(z.number().nonnegative()),
    }),
  ),
  preparacion: z.object({
    productos: z.array(
      z.object({
        id: z.string(),
        objetivoId: z.string().nullable(),
        codigoDnp: z.string().nullable(),
        nombre: z.string(),
        unidad: z.string().nullable(),
        sitioIds: z.array(z.string()),
        componenteId: z.string().nullable(),
        indicadores: z.array(
          z.object({ id: z.string(), codigoDnp: z.string().nullable(), nombre: z.string(), unidad: z.string().nullable(), meta: dato(z.number()) }),
        ),
        actividades: z.array(
          z.object({
            id: z.string(),
            nombre: z.string(),
            etapa: z.enum(["preinversion", "inversion", "operacion"]),
            cronogramaId: z.string().nullable(),
          }),
        ),
      }),
    ),
  }),
}) satisfies z.ZodType<ModeloMga>;

const id = z.string().trim().min(1);
const textoCorto = z.string().max(600);
const opcionalTexto = z.string().max(200).nullable();
const etapa = z.enum(["preinversion", "inversion", "operacion"]);
const instrumento = z.enum(["pnd", "departamental", "municipal", "sectorial", "reconstruccion"]);

/**
 * Los cambios de estructura y de texto del modelo (`OperacionModelo` sin
 * `fijarDato`): las cifras y su respaldo van por otro camino, porque el
 * respaldo lo pone el servidor y no quien pide el cambio.
 */
export const operacionEstructuralSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("texto"), campo: z.enum(["problema", "objetivoGeneral", "poblacion"]), texto: z.string().max(2000) }),
  z.object({ op: z.literal("agregarNodo"), arbol: z.enum(["causas", "efectos"]), texto: textoCorto, padreId: id.nullable() }),
  z.object({ op: z.literal("cambiarNodo"), id, texto: textoCorto.optional(), padreId: id.nullable().optional() }),
  z.object({ op: z.literal("agregarObjetivo"), texto: textoCorto, causaIds: z.array(id).max(30) }),
  z.object({ op: z.literal("cambiarObjetivo"), id, texto: textoCorto.optional(), causaIds: z.array(id).max(30).optional() }),
  z.object({ op: z.literal("agregarSitio"), nombre: z.string().max(200), municipio: z.string().max(100), codigoOficial: opcionalTexto }),
  z.object({ op: z.literal("cambiarSitio"), id, nombre: z.string().max(200).optional(), municipio: z.string().max(100).optional(), codigoOficial: opcionalTexto.optional() }),
  z.object({
    op: z.literal("agregarProducto"),
    nombre: textoCorto,
    objetivoId: id.nullable(),
    codigoDnp: opcionalTexto,
    unidad: opcionalTexto,
    sitioIds: z.array(id).max(200),
    componenteId: id.nullable(),
  }),
  z.object({
    op: z.literal("cambiarProducto"),
    id,
    nombre: textoCorto.optional(),
    objetivoId: id.nullable().optional(),
    codigoDnp: opcionalTexto.optional(),
    unidad: opcionalTexto.optional(),
    sitioIds: z.array(id).max(200).optional(),
    componenteId: id.nullable().optional(),
  }),
  z.object({ op: z.literal("agregarIndicador"), productoId: id, nombre: textoCorto, codigoDnp: opcionalTexto, unidad: opcionalTexto }),
  z.object({ op: z.literal("cambiarIndicador"), id, nombre: textoCorto.optional(), codigoDnp: opcionalTexto.optional(), unidad: opcionalTexto.optional() }),
  z.object({ op: z.literal("agregarActividad"), productoId: id, nombre: textoCorto, etapa }),
  z.object({ op: z.literal("cambiarActividad"), id, nombre: textoCorto.optional(), etapa: etapa.optional(), productoId: id.optional() }),
  z.object({ op: z.literal("agregarAlineacion"), instrumento, programa: textoCorto, meta: opcionalTexto }),
  z.object({ op: z.literal("cambiarAlineacion"), id, instrumento: instrumento.optional(), programa: textoCorto.optional(), meta: opcionalTexto.optional() }),
  z.object({ op: z.literal("quitar"), id }),
]);

export type OperacionEstructural = z.infer<typeof operacionEstructuralSchema>;

/** Una cifra del modelo, por dónde está (`RutaDato`). */
export const rutaDatoSchema = z.discriminatedUnion("dato", [
  z.object({ dato: z.literal("magnitud") }),
  z.object({ dato: z.literal("poblacion_afectada") }),
  z.object({ dato: z.literal("poblacion_objetivo") }),
  z.object({ dato: z.literal("beneficiarios"), id }),
  z.object({ dato: z.literal("meta"), id }),
]);

/** El valor de una cifra: un número o, para la magnitud del problema, cantidad, unidad y año. */
export const valorDatoSchema = z.union([
  z.number().finite(),
  z.object({ cantidad: z.number().finite().nonnegative(), unidad: z.string().trim().min(1).max(80), anio: z.number().int().min(1990).max(2100) }),
]);
