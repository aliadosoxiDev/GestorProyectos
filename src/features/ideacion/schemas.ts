import { z } from "zod";
import type { ObservacionIdea } from "@/db/schema";
import { MAX_OPCIONES, MAX_PREGUNTAS } from "./domain/preguntas";
import { eleccionModeloSchema, hiloDestinoSchema } from "@/features/conversaciones/schemas";
import { FASES } from "@/features/catalogos/fases";
import { LINEAS_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { TIPOLOGIAS_IDS } from "@/features/catalogos/tipologias";
import { TIPOS } from "@/features/catalogos/tipos-intervencion";
import { CLAVES_CAMPOS_EDITABLES, CLAVES_LISTAS, CLAVES_LISTAS_DE_TEXTO, type OperacionFicha } from "./domain/edicion";

/** Lo que pide la persona al lanzar una ideación o al pedir ajustes. */
const indicaciones = z.string().trim().max(3000);

export const solicitudIdeaSchema = z.object({
  proyectoId: z.uuid(),
  indicaciones: indicaciones.nullable(),
  ...hiloDestinoSchema.shape,
  ...eleccionModeloSchema.shape,
});

export const cancelarIdeaSchema = z.object({
  ideacionId: z.uuid(),
});

/** Decisión humana sobre la idea. Pedir ajustes exige decir cuáles. */
export const revisionIdeaSchema = z.discriminatedUnion("aprobada", [
  z.object({ ideacionId: z.uuid(), aprobada: z.literal(true), comentario: indicaciones.nullable() }),
  z.object({ ideacionId: z.uuid(), aprobada: z.literal(false), comentario: indicaciones.min(1, "Di qué ajustar") }),
]);

/**
 * Respuestas del equipo a las preguntas de Hugo. Por pregunta: una opción, o
 * `otra` con texto libre. La pregunta que no aparece la decide Hugo.
 */
export const respuestasIdeaSchema = z.object({
  ideacionId: z.uuid(),
  respuestas: z
    .array(
      z.object({
        preguntaId: z.string().min(1).max(20),
        opcionId: z.string().min(1).max(20).nullable(),
        otra: z.string().trim().max(1000).nullable(),
      }),
    )
    .max(MAX_PREGUNTAS),
  /** Lo que el equipo escribió en el hilo al responder, aparte de las opciones. */
  nota: z.string().trim().max(3000).nullish(),
  ...eleccionModeloSchema.shape,
});

export const detenerRespuestaSchema = z.object({
  hiloId: z.uuid(),
  /** El mensaje del equipo que Hugo está contestando. */
  mensajeId: z.uuid(),
});

export const deshacerEdicionSchema = z.object({
  ideacionId: z.uuid(),
  /** El mensaje de Hugo con la edición que se deshace. */
  mensajeId: z.uuid(),
});

const textoCompleto = z.string().describe("El texto final y completo, listo para quedar en la ficha.");

/** Una operación de `editarFicha`. Lo que no cumple la plantilla lo rechaza el código (`aplicarOperaciones`). */
export const operacionFichaSchema = z.discriminatedUnion("operacion", [
  z.object({
    operacion: z.literal("reescribir"),
    campo: z.enum(CLAVES_CAMPOS_EDITABLES),
    indice: z
      .number()
      .int()
      .nullable()
      .describe("En causas, efectos, objetivosEspecificos y productos, la posición del elemento (1 es el primero). null en los demás campos."),
    texto: textoCompleto,
  }),
  z.object({ operacion: z.literal("agregar"), campo: z.enum(CLAVES_LISTAS_DE_TEXTO), texto: textoCompleto }),
  z.object({
    operacion: z.literal("quitar"),
    campo: z.enum(CLAVES_LISTAS),
    indice: z.number().int().describe("Posición del elemento que quitas (1 es el primero)."),
  }),
  z.object({
    operacion: z.literal("cifraPoblacion"),
    cantidad: z.number().int().nullable().describe("Personas beneficiarias. null para quitar la cifra."),
    fuente: z.string().nullable().describe("De dónde sale la cifra: la entidad y la URL o el documento. null si quitas la cifra."),
  }),
  z.object({
    operacion: z.literal("costo"),
    rango: z.string().nullable().describe("Orden de magnitud en pesos colombianos, como rango. null si no hay base para estimarlo."),
    base: z.string().nullable().describe("En qué se basa: proyectos similares, precios de referencia o cotizaciones."),
  }),
  z.object({
    operacion: z.literal("agregarFuente"),
    titulo: z.string(),
    url: z.string().nullable().describe("URL exacta de una página de la investigación o de tus búsquedas. null si sale de un documento."),
    documento: z.string().nullable().describe("Nombre exacto del documento del expediente o de la biblioteca. null si sale de internet."),
    aporta: z.string().describe("Qué dato concreto de la idea sale de esta fuente."),
  }),
  z.object({
    operacion: z.literal("corregirFuente"),
    indice: z.number().int().describe("Posición de la fuente desde 1. No cambia, así que sus citas [n] siguen igual."),
    titulo: z.string(),
    documento: z.string().nullable().optional().describe("Nombre exacto del archivo del expediente o de la biblioteca de donde sale, si hay que corregirlo. null para dejar el que tiene."),
    aporta: z.string().describe("Qué dato concreto sale de esta fuente y en qué estado está (por ejemplo, borrador sin firmar)."),
  }),
  z.object({ operacion: z.literal("agregarAlineacion"), instrumento: z.string(), como: z.string() }),
  z.object({ operacion: z.literal("agregarSoporte"), documento: z.string(), expide: z.string(), motivo: z.string() }),
]);

// El esquema y el tipo de `edicion.ts` deben describir las mismas operaciones.
true satisfies z.infer<typeof operacionFichaSchema> extends OperacionFicha ? true : false;

/* -------------------------------------------------------------------------- */
/*                           Salida del investigador                           */
/* -------------------------------------------------------------------------- */

export const informeInvestigacionSchema = z.object({
  secciones: z
    .array(
      z.object({
        tema: z
          .string()
          .describe("Tema de la sección: la necesidad y sus indicadores, población, planes de desarrollo, emergencias declaradas en el territorio, proyectos parecidos."),
        hallazgos: z.array(
          z.object({
            evidencia: z.string().nullable().describe("Identificador E- del fragmento leído, null para búsqueda nativa sin lectura."),
            cita: z.string().nullable().describe("Fragmento literal de 12 a 300 caracteres de leer_pagina o de una fila de Datos Abiertos. null si no hay lectura."),
            dato: z.string().describe("El hallazgo en una o dos frases, con la cifra si la hay."),
            url: z
              .string()
              .nullable()
              .describe("URL exacta de la página de donde sale, tal como apareció en tus búsquedas. null si no viene de una página."),
            fecha: z.string().nullable().describe("Fecha del dato o de la publicación, si la página la trae. null si no."),
          }),
        ),
      }),
    )
    .describe("Una sección por tema con lo que encontraste."),
  vacios: z.array(z.string()).describe("Lo que buscaste y no encontraste con una fuente."),
});

export type InformeInvestigacion = z.infer<typeof informeInvestigacionSchema>;

/* -------------------------------------------------------------------------- */
/*                             Salida del ideador                              */
/* -------------------------------------------------------------------------- */

const fuenteSchema = z.object({
  titulo: z.string().describe("Título de la página o del documento."),
  url: z.string().nullable().describe("URL exacta de la página consultada. null si el dato no viene de internet."),
  documento: z
    .string()
    .nullable()
    .describe("Nombre exacto del archivo, copiado del inventario del expediente o de la biblioteca, con su extensión. No una descripción ni un grupo de archivos: cada archivo es una fuente. null si viene de internet."),
  aporta: z.string().describe("Qué dato concreto de la idea sale de esta fuente."),
});

export const perfilIdeaSchema = z.object({
  nombre: z
    .string()
    .describe("Nombre propuesto con la regla de la MGA: proceso (construcción, mejoramiento, dotación...) + objeto + localización."),
  resumen: z.string().describe("La idea en 2 a 4 frases: qué se hace, dónde, para quién y por qué."),
  problema: z
    .string()
    .describe("Problema central en forma de situación negativa que afecta a la población, no como falta de una solución."),
  causas: z.array(z.string()).describe("Causas directas del problema, de 2 a 5. Las indirectas se desarrollan en la formulación."),
  efectos: z.array(z.string()).describe("Consecuencias del problema sobre la población o el territorio, de 2 a 5. No llevan riesgos ni límites del proyecto, y no hacen pareja con las causas."),
  poblacion: z.object({
    descripcion: z.string().describe("Quiénes son los afectados y beneficiarios."),
    cantidad: z.number().nullable().describe("Número de personas beneficiarias. null si no hay un dato con fuente."),
    fuente: z.string().nullable().describe("De dónde sale la cifra. null si no hay cifra."),
  }),
  objetivoGeneral: z.string().describe("El problema central expresado en positivo."),
  objetivosEspecificos: z.array(z.string()).describe("Uno por cada causa directa que se ataca."),
  alternativa: z.object({
    descripcion: z.string().describe("La alternativa de solución propuesta."),
    productos: z.array(z.string()).describe("Productos de la cadena de valor, con su nombre en el catálogo del DNP. No uno por cada bien que se compra: los bienes van en la descripción."),
  }),
  localizacion: z.string().describe("Departamento, municipios y, si se sabe, veredas o sedes."),
  vinculoEmergencia: z
    .string()
    .nullable()
    .describe("En Obras por Impuestos para la Reconstrucción: emergencia o desastre declarado al que responde y cómo. null en la modalidad ordinaria."),
  alineacion: z
    .array(z.object({ instrumento: z.string(), como: z.string() }))
    .describe("Plan Nacional de Desarrollo, plan de desarrollo territorial, plan sectorial o de reconstrucción con que se alinea."),
  costoEstimado: z
    .object({
      rango: z.string().describe("Orden de magnitud en pesos colombianos, como rango."),
      base: z.string().describe("En qué se basa: proyectos similares, precios de referencia, cotizaciones."),
    })
    .nullable()
    .describe("null si no hay base para estimarlo."),
  clasificacion: z.object({
    modalidad: z.enum(MODALIDADES).nullable(),
    lineaInversion: z.enum(LINEAS_INVERSION).nullable(),
    tipoIntervencion: z.enum(TIPOS).nullable(),
    tipologia: z.enum(TIPOLOGIAS_IDS).nullable().describe("Solo si la línea distingue tipologías. null si no."),
    fase: z.enum(FASES).nullable(),
    justificacion: z.string().describe("Por qué esa clasificación, citando el Anexo 1 o el manual cuando aplique."),
  }),
  soportes: z
    .array(
      z.object({
        documento: z.string().describe("Soporte que habrá que conseguir (certificado, estudio, cotización...)."),
        expide: z.string().describe("Quién lo expide o lo elabora."),
        motivo: z.string().describe("Qué requisito o norma lo pide."),
      }),
    )
    .describe("Soportes que exigirá la clasificación propuesta y que no están en el expediente."),
  vacios: z.array(z.string()).describe("Datos que no pudiste confirmar con una fuente y que el equipo debe conseguir."),
  fuentes: z
    .array(fuenteSchema)
    .describe(
      "Cada dato con cifra o hecho verificable lleva su fuente aquí. En los textos del perfil cítala por su posición desde 1 entre corchetes, como [1] o [1, 2].",
    ),
});

/**
 * Primera ronda: antes de armar el perfil, Hugo puede devolver preguntas al
 * equipo. Si pregunta, el perfil va en null y se arma con las respuestas.
 */
export const planteamientoIdeaSchema = z.object({
  preguntas: z
    .array(
      z.object({
        pregunta: z
          .string()
          .describe("Una sola pregunta de máximo 20 palabras que termina en signo de interrogación. Sin contexto ni instrucciones: eso va en porQue."),
        porQue: z
          .string()
          .describe("En una o dos frases: qué encontraste que te deja en duda y qué cambia en el perfil según la respuesta."),
        opciones: z
          .array(z.string())
          .describe(
            `De 2 a ${MAX_OPCIONES} respuestas concretas y excluyentes, cada una en una frase, sin letra ni "Opción A" al inicio. No incluyas una opción de "otra" o "ninguna": la pantalla ya deja escribir otra respuesta.`,
          ),
      }),
    )
    .describe(`Vacío si puedes armar el perfil sin preguntar. Máximo ${MAX_PREGUNTAS}, solo dudas que cambian el perfil de fondo.`),
  perfil: perfilIdeaSchema.nullable().describe("null si haces preguntas. Si no preguntas, el perfil completo."),
});

/* -------------------------------------------------------------------------- */
/*                            Salida del validador                             */
/* -------------------------------------------------------------------------- */

export const ASPECTOS_VALIDACION = {
  problema: "Problema",
  coherencia: "Coherencia",
  territorio: "Territorio y emergencia",
  clasificacion: "Clasificación",
  evidencia: "Evidencia",
  soportes: "Soportes",
  alcance: "Alcance",
} as const;

export type AspectoValidacion = keyof typeof ASPECTOS_VALIDACION;

/** Las etiquetas de una lista: C1, C2... */
const etiquetas = (letra: string, cuantas: number) => Array.from({ length: cuantas }, (_, i) => `${letra}${i + 1}`);

/** Un objeto con un campo fijo por etiqueta. */
const porEtiqueta = <T extends z.ZodType>(letra: string, cuantas: number, elemento: T) =>
  z.object(Object.fromEntries(etiquetas(letra, cuantas).map((e) => [e, elemento])) as Record<string, T>);

/** Cuántos elementos hay de cada tipo en lo que se valida. */
export type CuantosElementos = { causas: number; efectos: number; objetivos: number; anteriores: number; municipios: readonly string[] };

const revisionCausa = (objetivos: number) =>
  z.object({
    razon: z.string().describe("En una o dos frases: si explica el problema y qué objetivo específico la ataca, nombrándolo."),
    esDirecta: z.boolean().describe("true si explica el problema y el proyecto la ataca. La falta de un inventario, un diagnóstico o un estudio es directa solo si el proyecto lo entrega. Coincide con tu razón."),
    // Aparte de la etiqueta: DeepSeek respondía ninguno en causas que su razón daba por atacadas.
    tieneObjetivo: z.boolean().describe("true si algún objetivo específico de la lista O ataca esta causa, aunque ataque varias. Coincide con tu razón."),
    objetivo: z.enum([...etiquetas("O", objetivos), "ninguno"]).describe("El objetivo específico cuyo texto ataca esta causa. ninguno solo si tieneObjetivo es false."),
    sugerencia: z.string().nullable().describe("Qué cambiar si no es directa o no tiene objetivo. null si está bien."),
  });

const revisionEfecto = (causas: number) =>
  z.object({
    razon: z.string().describe("En una o dos frases: qué hecho describe, y con qué causa coincide ese hecho si coincide con alguna."),
    // Aparte de la etiqueta: el modelo local elegía una causa aunque su razón dijera que no repite ninguna.
    repite: z.boolean().describe("true si el efecto y una causa describen el mismo hecho, aunque cambien las palabras o el sujeto. false si el efecto es algo distinto que pasa después. Coincide con tu razón."),
    repiteCausa: z.enum([...etiquetas("C", causas), "ninguna"]).describe("La causa que describe el mismo hecho. ninguna si repite es false."),
    esConsecuencia: z.boolean().describe("true si es una consecuencia del problema para la población o el territorio. false si es un riesgo, un límite del proyecto o una situación anterior a la emergencia."),
    sugerencia: z.string().nullable().describe("Qué cambiar si repite una causa o no es consecuencia. null si está bien."),
  });

const seguimiento = z.object({
  motivo: z.string().describe("Qué la resuelve o por qué estaba equivocada. Si sigue, por qué sigue."),
  estado: z
    .enum(["sigue", "resuelta", "equivocada"])
    .describe("sigue: nada la resuelve. resuelta: un cambio de la ficha o el cotejo de cifras la resuelve. equivocada: contradice los documentos o tus reglas."),
});

const falla = z.object({
  severidad: z
    .enum(["alta", "media", "baja"])
    .describe("alta: la idea no puede seguir así (dato inventado, territorio o línea no elegible, problema mal planteado). media: hay que corregirlo antes de estructurar. baja: conviene mejorarlo."),
  detalle: z.string().describe("Qué está mal, citando la parte de la idea."),
  sugerencia: z.string().describe("Qué debe cambiar el ideador."),
});

/** Con más municipios, copiar la clasificación de cada uno alarga la respuesta sin ayudar. */
const MAX_MUNICIPIOS = 40;

/**
 * Los puntos que revisa el validador, cada uno con su razón antes de sus
 * fallas. Con una sola lista libre de observaciones, DeepSeek la dejaba vacía:
 * pasó una idea que decía que doce municipios eran ZOMAC y PDET y que pagaba
 * salarios. En territorio y alcance copia primero lo que va a comparar.
 */
const puntosDeRevision = (municipios: readonly string[]) => {
  const base = {
    razon: z.string().describe("En una a tres frases: qué comparaste y qué es lo más débil de la idea en este punto. Di si es una falla según tus reglas."),
    fallas: z.array(falla).describe("Las fallas de este punto que dice tu razón. Vacío si no hay: no escribas una falla para decir que está bien. Cada falla va en un solo punto, el que mejor la nombra."),
  };
  const punto = z.object(base);
  return z.object({
    problema: punto,
    coherencia: punto,
    territorio:
      municipios.length > 0 && municipios.length <= MAX_MUNICIPIOS
        ? z.object({
            segunLaIdea: z
              .object(Object.fromEntries(municipios.map((m) => [m, z.enum(["zomac", "pdet", "zomac_y_pdet", "ninguna", "no_lo_dice"])])))
              .describe("Lo que afirma la idea de cada municipio en cualquiera de sus textos, aunque la tabla ZOMAC y PDET diga otra cosa. Si dice que solo unos lo son, los demás son ninguna. Si dice que todos lo son, todos. Compáralo con la tabla en tu razón."),
            ...base,
          })
        : punto,
    clasificacion: punto,
    evidencia: punto,
    soportes: punto,
    alcance: z.object({
      componentes: z
        .array(
          z.object({
            componente: z.string().describe("Lo que se paga, copiado de la alternativa."),
            tipo: z
              .enum(["obra", "dotacion", "servicio_escolar", "formacion", "funcionamiento", "subsidio_a_hogares"])
              .describe("Qué es por lo que se paga, no por lo que lo acompaña. Los salarios y gastos corrientes son funcionamiento. Lo que se paga por los hogares es subsidio_a_hogares."),
          }),
        )
        .describe("Todos los componentes de la alternativa, uno por uno."),
      ...base,
    }),
  });
};

/**
 * La salida del validador para una ficha, con un campo por cada causa, efecto
 * y observación anterior. Con listas y texto libre, DeepSeek escribía una
 * explicación donde iba el objetivo, y el modelo local a veces repetía los
 * mismos efectos hasta llenar el tope de salida. Así no se omite ni se repite
 * ninguno.
 */
export const salidaValidadorSchema = ({ causas, efectos, objetivos, anteriores, municipios }: CuantosElementos) => z.object({
  // Va primero: el modelo revisa cada elemento antes de escribir sus observaciones.
  revision: z
    .object({
      causas: porEtiqueta("C", causas, revisionCausa(objetivos)),
      efectos: porEtiqueta("E", efectos, revisionEfecto(causas)),
    })
    .describe("Todas las causas y todos los efectos, también los que están bien."),
  anteriores: porEtiqueta("A", anteriores, seguimiento).describe("Cada observación de tu dictamen anterior. Vacío si no recibes uno."),
  puntos: puntosDeRevision(municipios).describe("Los siete puntos de la revisión, también los que están bien."),
  // Va al final: escrito antes que las fallas, el modelo decía que la idea pasaba y ya no buscaba ninguna.
  resumen: z.string().describe("Tu dictamen en 1 a 3 frases, con las fallas que encontraste."),
});

/** Las fallas de los siete puntos como observaciones. */
export const observacionesDePuntos = (puntos: z.infer<ReturnType<typeof puntosDeRevision>>): ObservacionIdea[] =>
  (Object.keys(ASPECTOS_VALIDACION) as AspectoValidacion[]).flatMap((aspecto) => puntos[aspecto].fallas.map((f) => ({ aspecto, ...f })));

type ConEtiqueta<T> = T & { etiqueta: string };

/** La revisión de cada causa y cada efecto que hace el validador. */
export type RevisionElementos = {
  causas: ConEtiqueta<z.infer<ReturnType<typeof revisionCausa>>>[];
  efectos: ConEtiqueta<z.infer<ReturnType<typeof revisionEfecto>>>[];
};

/** Qué pasó con una observación del dictamen anterior. */
export type SeguimientoObservacion = ConEtiqueta<z.infer<typeof seguimiento>>;

/** Los campos por etiqueta como lista, que es como los usa el dominio. */
export const enLista = <T extends object>(porEtiqueta: Record<string, T>): ConEtiqueta<T>[] =>
  Object.entries(porEtiqueta).map(([etiqueta, valor]) => ({ etiqueta, ...valor }));
