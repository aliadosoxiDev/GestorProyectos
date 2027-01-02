import { z } from "zod";
import type { ModeloMga, TipoRiesgo } from "@/db/schema/modelos-mga";
import { FACTORES_LOCALIZACION } from "./domain/localizacion";
import { CLAVES_PAPEL } from "./domain/participantes";
import { NOMBRE_TIPO_RIESGO } from "./domain/riesgos";

const citaSchema = z.object({
  claudePor: z.string().optional(),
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

/** Qué cuenta una meta en el alcance que confirmó el equipo. */
export const medidaAlcanceSchema = z.object({
  mide: z.enum(["sedes", "unidades"]).describe("sedes: cuántas sedes o activos reciben los componentes. unidades: cuántas unidades se entregan de ellos."),
  componentes: z.array(z.string().trim().min(1).max(200)).max(20).describe("Los nombres de los componentes, como están en el alcance. Vacío con sedes: todas."),
});

const respaldoSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("con_fuente"), cita: citaSchema }),
  z.object({ tipo: z.literal("confirmado"), por: z.string(), cita: citaSchema.nullable(), alcance: medidaAlcanceSchema.optional() }),
  z.object({ tipo: z.literal("sin_respaldo"), nota: z.string().nullable() }),
]);

const dato = <T extends z.ZodType>(valor: T) =>
  z.object({ valor: valor.nullable(), respaldo: respaldoSchema, actualizadoPor: z.string().nullable(), actualizadoEn: z.string() });

const nodoSchema = z.object({ id: z.string(), texto: z.string(), padreId: z.string().nullable() });

const tipoRiesgo = z.enum(Object.keys(NOMBRE_TIPO_RIESGO) as [TipoRiesgo, ...TipoRiesgo[]]);

const escala = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);

const factorLocalizacion = z.enum(FACTORES_LOCALIZACION);

/** Los indicadores del objetivo general y los de gestión. */
const seguimientoSchema = z.array(
  z.object({ id: z.string(), codigoDnp: z.string().nullable(), nombre: z.string(), unidad: z.string().nullable(), meta: dato(z.number()), verificacion: z.string() }),
);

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
    indicadoresObjetivo: seguimientoSchema.optional(),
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
  soporteTerritorio: z
    .object({ evidencias: z.array(citaSchema).min(1), acreditadoPor: z.string(), acreditadoEn: z.string() })
    .nullable()
    .optional(),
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
        principal: z.boolean().optional(),
        indicadores: z.array(
          z.object({ id: z.string(), codigoDnp: z.string().nullable(), nombre: z.string(), unidad: z.string().nullable(), meta: dato(z.number()) }),
        ),
        actividades: z.array(
          z.object({
            id: z.string(),
            nombre: z.string(),
            etapa: z.enum(["preinversion", "inversion", "operacion"]),
            cronogramaId: z.string().nullable(),
            partidaIds: z.array(z.string()).optional(),
          }),
        ),
      }),
    ),
    // Con valor por defecto: un modelo de antes de la fase 6 (una foto, un deshacer) no los trae.
    necesidades: z
      .array(
        z.object({
          id: z.string(),
          bien: z.string(),
          unidad: z.string(),
          serie: z.array(z.object({ anio: z.number().int(), oferta: dato(z.number().nonnegative()), demanda: dato(z.number().nonnegative()) })),
        }),
      )
      .default([]),
    alternativas: z
      .array(
        z.object({
          id: z.string(),
          nombre: z.string(),
          descripcion: z.string(),
          seleccionada: z.boolean(),
          costoInversion: dato(z.number().nonnegative()),
          motivo: z.string(),
        }),
      )
      .default([]),
    riesgos: z
      .array(
        z.object({
          id: z.string(),
          nivel: z.enum(["proposito", "componente", "actividad"]),
          refId: z.string().nullable(),
          tipo: tipoRiesgo,
          descripcion: z.string(),
          probabilidad: escala,
          impacto: escala,
          efectos: z.string(),
          mitigacion: z.string(),
          supuesto: z.string().optional(),
        }),
      )
      .default([]),
    operacion: z.object({ responsable: z.string(), descripcion: z.string(), costoAnual: dato(z.number().nonnegative()) }).nullable().default(null),
    beneficios: z
      .array(
        z.object({
          id: z.string(),
          tipo: z.enum(["beneficio", "costo_evitado", "ingreso"]),
          descripcion: z.string(),
          unidad: z.string(),
          serie: z.array(z.object({ anio: z.number().int(), cantidad: dato(z.number().nonnegative()), valorUnitario: dato(z.number().nonnegative()) })),
        }),
      )
      .default([]),
    analisisTecnico: z.string().optional(),
    factoresLocalizacion: z.array(factorLocalizacion).optional(),
  }),
  // Con valor por defecto: un modelo de antes de la fase 7 (una foto, un deshacer) no los trae.
  evaluacion: z
    .object({
      metodo: z.enum(["costo_beneficio", "costo_eficiencia"]).nullable(),
      anioInicio: z.number().int().min(1990).max(2100).nullable(),
      horizonteAnios: z.number().int().min(1).max(50).nullable(),
      parametros: z.string().nullable(),
      clasificaciones: z.array(z.object({ clave: z.string(), fila: z.number().int().positive() })).optional(),
      desgloses: z
        .array(z.object({ partidaId: z.string(), partes: z.array(z.object({ fila: z.number().int().positive(), valor: z.number().positive() })).min(1), respaldo: respaldoSchema }))
        .optional(),
    })
    .default({ metodo: null, anioInicio: null, horizonteAnios: null, parametros: null }),
  programacion: z
    .object({
      metasPorVigencia: z.array(z.object({ indicadorId: z.string(), vigencia: z.number().int(), meta: z.number() })),
      fuentes: z.array(
        z.object({
          id: z.string(),
          tipo: z.enum(["oxi", "entidad_territorial", "otra"]),
          entidad: z.string(),
          vigencia: z.number().int(),
          valor: dato(z.number().nonnegative()),
        }),
      ),
      focalizacion: z.array(z.object({ id: z.string(), categoria: z.string(), beneficiarios: dato(z.number().nonnegative()) })),
      indicadoresGestion: seguimientoSchema.optional(),
    })
    .default({ metasPorVigencia: [], fuentes: [], focalizacion: [] }),
}) satisfies z.ZodType<ModeloMga, unknown>;

const id = z.string().trim().min(1);
const textoCorto = z.string().max(600);
const opcionalTexto = z.string().max(200).nullable();
const etapa = z.enum(["preinversion", "inversion", "operacion"]);
const instrumento = z.enum(["pnd", "departamental", "municipal", "sectorial", "reconstruccion"]);
const anio = z.number().int().min(1990).max(2100);
const anios = z.array(anio).max(30);
const nivelRiesgo = z.enum(["proposito", "componente", "actividad"]).describe("proposito es el objetivo general y componente es un producto.");
const tipoBeneficio = z.enum(["beneficio", "costo_evitado", "ingreso"]);
const textoLargo = z.string().max(2000);
const tipoFuente = z.enum(["oxi", "entidad_territorial", "otra"]);
const actor = z.enum(["Nacional", "Departamental", "Municipal", "Otro"]);
const posicion = z.enum(["cooperante", "beneficiario", "oponente", "perjudicado"]);
const papel = z
  .enum(CLAVES_PAPEL)
  .nullable()
  .optional()
  .describe("Qué es en Obras por Impuestos: sector (ministerio o entidad del sector), art, dnp, contribuyente, territorial (alcaldía o gobernación) o comunidad. El código escribe su papel fijo al comienzo de la contribución. null si no es ninguna.");
const coordenadas = z
  .object({ latitud: z.number(), longitud: z.number() })
  .nullable()
  .describe("En grados decimales. En Colombia la longitud es negativa.");
const supuesto = textoCorto.describe("El riesgo dicho como la condición que se debe cumplir (el proveedor entrega a tiempo). No es la mitigación.");

/**
 * Los cambios de estructura y de texto del modelo (`OperacionModelo` sin
 * `fijarDato`): las cifras y su respaldo van por otro camino, porque el
 * respaldo lo pone el servidor y no quien pide el cambio.
 */
const partidaIds = z
  .array(z.string().min(1).max(80))
  .max(500)
  .describe("Los ítems del presupuesto que ejecuta la actividad, con los ids que trae la cadena de valor. Reemplaza los que tenía. Un ítem es de una sola actividad: si era de otra, pasa a esta.");

export const operacionEstructuralSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("texto"), campo: z.enum(["problema", "objetivoGeneral", "poblacion", "analisisTecnico"]), texto: z.string().max(4000) }),
  z.object({ op: z.literal("agregarNodo"), arbol: z.enum(["causas", "efectos"]), texto: textoCorto, padreId: id.nullable() }),
  z.object({ op: z.literal("cambiarNodo"), id, texto: textoCorto.optional(), padreId: id.nullable().optional() }),
  z.object({ op: z.literal("agregarObjetivo"), texto: textoCorto, causaIds: z.array(id).max(30) }),
  z.object({ op: z.literal("cambiarObjetivo"), id, texto: textoCorto.optional(), causaIds: z.array(id).max(30).optional() }),
  z.object({ op: z.literal("agregarSitio"), nombre: z.string().max(200), municipio: z.string().max(100), codigoOficial: opcionalTexto, coordenadas: coordenadas.optional() }),
  z.object({ op: z.literal("cambiarSitio"), id, nombre: z.string().max(200).optional(), municipio: z.string().max(100).optional(), codigoOficial: opcionalTexto.optional(), coordenadas: coordenadas.optional() }),
  z.object({
    op: z.literal("agregarParticipante"),
    actor,
    entidad: z.string().max(200),
    posicion,
    interes: textoCorto.describe("Qué espera del proyecto."),
    papel,
    contribucion: textoCorto.describe("Con papel, solo lo propio de este proyecto que tenga soporte o esté por confirmar, o vacío. Sin papel, qué pone o hace en el proyecto."),
  }),
  z.object({
    op: z.literal("cambiarParticipante"),
    id,
    actor: actor.optional(),
    entidad: z.string().max(200).optional(),
    posicion: posicion.optional(),
    interes: textoCorto.optional(),
    papel,
    contribucion: textoCorto.optional().describe("Reemplaza la que había. Con papel, solo lo propio de este proyecto."),
  }),
  z.object({ op: z.literal("agregarCaracteristica"), categoria: z.string().max(200).describe("Un grupo de la población objetivo: Femenino, 6 a 11 años, Víctimas.") }),
  z.object({ op: z.literal("cambiarCaracteristica"), id, categoria: z.string().max(200) }),
  z.object({
    op: z.literal("agregarSeguimiento"),
    mide: z.enum(["objetivo", "gestion"]).describe("objetivo: mide el objetivo general. gestion: mide cómo se ejecuta el proyecto."),
    nombre: textoCorto,
    codigoDnp: opcionalTexto,
    unidad: opcionalTexto,
    verificacion: textoCorto.describe("El documento con que se comprueba."),
  }),
  z.object({
    op: z.literal("cambiarSeguimiento"),
    id,
    nombre: textoCorto.optional(),
    codigoDnp: opcionalTexto.optional(),
    unidad: opcionalTexto.optional(),
    verificacion: textoCorto.optional(),
  }),
  z.object({ op: z.literal("localizacion"), factores: z.array(factorLocalizacion).max(FACTORES_LOCALIZACION.length).describe("Todos los que pesaron: reemplaza los que había.") }),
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
    principal: z
      .boolean()
      .optional()
      .describe("true para que sea el producto principal, el que lleva los costos transversales del presupuesto (se lo quita a los demás). false para que lo decida el código."),
  }),
  z.object({ op: z.literal("agregarIndicador"), productoId: id, nombre: textoCorto, codigoDnp: opcionalTexto, unidad: opcionalTexto }),
  z.object({ op: z.literal("cambiarIndicador"), id, nombre: textoCorto.optional(), codigoDnp: opcionalTexto.optional(), unidad: opcionalTexto.optional() }),
  z.object({ op: z.literal("agregarActividad"), productoId: id, nombre: textoCorto, etapa }),
  z.object({ op: z.literal("cambiarActividad"), id, nombre: textoCorto.optional(), etapa: etapa.optional(), productoId: id.optional(), partidaIds: partidaIds.optional() }),
  z.object({ op: z.literal("agregarAlineacion"), instrumento, programa: textoCorto, meta: opcionalTexto }),
  z.object({ op: z.literal("cambiarAlineacion"), id, instrumento: instrumento.optional(), programa: textoCorto.optional(), meta: opcionalTexto.optional() }),
  z.object({
    op: z.literal("agregarRiesgo"),
    nivel: nivelRiesgo,
    refId: id.nullable().describe("Null para el objetivo general. El id del producto o de la actividad para los otros niveles."),
    tipo: tipoRiesgo,
    descripcion: textoCorto,
    probabilidad: escala,
    impacto: escala,
    efectos: textoCorto,
    mitigacion: textoCorto,
    supuesto: supuesto.optional(),
  }),
  z.object({
    op: z.literal("cambiarRiesgo"),
    id,
    nivel: nivelRiesgo.optional(),
    refId: id.nullable().optional(),
    tipo: tipoRiesgo.optional(),
    descripcion: textoCorto.optional(),
    probabilidad: escala.optional(),
    impacto: escala.optional(),
    efectos: textoCorto.optional(),
    mitigacion: textoCorto.optional(),
    supuesto: supuesto.optional(),
  }),
  z.object({ op: z.literal("agregarAlternativa"), nombre: textoCorto, descripcion: textoLargo, motivo: textoCorto, seleccionada: z.boolean() }),
  z.object({ op: z.literal("cambiarAlternativa"), id, nombre: textoCorto.optional(), descripcion: textoLargo.optional(), motivo: textoCorto.optional(), seleccionada: z.boolean().optional() }),
  z.object({ op: z.literal("agregarNecesidad"), bien: textoCorto, unidad: z.string().max(80), anios }),
  z.object({ op: z.literal("cambiarNecesidad"), id, bien: textoCorto.optional(), unidad: z.string().max(80).optional(), anios: anios.optional() }),
  z.object({ op: z.literal("operacion"), responsable: textoCorto.optional(), descripcion: textoLargo.optional() }),
  z.object({ op: z.literal("agregarBeneficio"), tipo: tipoBeneficio, descripcion: textoCorto, unidad: z.string().max(80), anios }),
  z.object({ op: z.literal("cambiarBeneficio"), id, tipo: tipoBeneficio.optional(), descripcion: textoCorto.optional(), unidad: z.string().max(80).optional(), anios: anios.optional() }),
  z.object({
    op: z.literal("clasificarRpc"),
    clave: z.string().min(1).max(240),
    fila: z.number().int().positive().nullable(),
  }),
  z.object({
    op: z.literal("evaluacion"),
    metodo: z.enum(["costo_beneficio", "costo_eficiencia"]).nullable().optional(),
    anioInicio: anio.nullable().optional().describe("El año de la primera inversión: el año 0 del flujo."),
    horizonteAnios: z.number().int().min(1).max(50).nullable().optional().describe("Años que se evalúan después del año 0."),
    parametros: z.string().max(80).nullable().optional().describe("El código de los parámetros del DNP con que se calcula."),
  }),
  z.object({
    op: z.literal("metaVigencia"),
    indicadorId: id,
    vigencia: anio,
    meta: z.number().finite().nullable().describe("Null quita la meta de esa vigencia."),
  }),
  z.object({ op: z.literal("agregarFuente"), tipo: tipoFuente, entidad: textoCorto, vigencia: anio }),
  z.object({ op: z.literal("cambiarFuente"), id, tipo: tipoFuente.optional(), entidad: textoCorto.optional(), vigencia: anio.optional() }),
  z.object({ op: z.literal("agregarFocalizacion"), categoria: textoCorto }),
  z.object({ op: z.literal("cambiarFocalizacion"), id, categoria: textoCorto }),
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
  z.object({ dato: z.literal("costo_alternativa"), id }),
  z.object({ dato: z.literal("costo_operacion") }),
  z.object({ dato: z.enum(["oferta", "demanda"]), id, anio }),
  z.object({ dato: z.enum(["beneficio_cantidad", "beneficio_valor"]), id, anio }),
  z.object({ dato: z.literal("fuente"), id }),
  z.object({ dato: z.literal("focalizacion"), id }),
  z.object({ dato: z.literal("caracteristica"), id }),
  z.object({ dato: z.literal("meta_seguimiento"), id }),
]);

/** El valor de una cifra: un número o, para la magnitud del problema, cantidad, unidad y año. */
export const valorDatoSchema = z.union([
  z.number().finite(),
  z.object({ cantidad: z.number().finite().nonnegative(), unidad: z.string().trim().min(1).max(80), anio: z.number().int().min(1990).max(2100) }),
]);
