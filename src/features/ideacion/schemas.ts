import { z } from "zod";
import { FASES } from "@/features/proyectos/fases";
import { LINEAS_INVERSION } from "@/features/proyectos/lineas-inversion";
import { MODALIDADES } from "@/features/proyectos/modalidades";
import { TIPOLOGIAS_IDS } from "@/features/proyectos/tipologias";
import { TIPOS } from "@/features/proyectos/tipos-intervencion";

/** Lo que pide la persona al lanzar una ideación o al pedir ajustes. */
const indicaciones = z.string().trim().max(3000);

export const solicitudIdeaSchema = z.object({
  proyectoId: z.uuid(),
  indicaciones: indicaciones.nullable(),
});

/** Decisión humana sobre la idea. Pedir ajustes exige decir cuáles. */
export const revisionIdeaSchema = z.discriminatedUnion("aprobada", [
  z.object({ ideacionId: z.uuid(), aprobada: z.literal(true), comentario: indicaciones.nullable() }),
  z.object({ ideacionId: z.uuid(), aprobada: z.literal(false), comentario: indicaciones.min(1, "Di qué ajustar") }),
]);

/* -------------------------------------------------------------------------- */
/*                           Salida del investigador                           */
/* -------------------------------------------------------------------------- */

export const informeInvestigacionSchema = z.object({
  secciones: z
    .array(
      z.object({
        tema: z
          .string()
          .describe("Tema de la sección: emergencias, población, indicadores del sector, planes de desarrollo, elegibilidad del territorio, proyectos parecidos."),
        hallazgos: z.array(
          z.object({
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
    .describe("Nombre exacto del documento del expediente o de la biblioteca de donde sale. null si viene de internet."),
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
  causas: z.array(z.string()).describe("Causas directas e indirectas del problema, de 2 a 5."),
  efectos: z.array(z.string()).describe("Efectos del problema sobre la población o el territorio, de 2 a 5."),
  poblacion: z.object({
    descripcion: z.string().describe("Quiénes son los afectados y beneficiarios."),
    cantidad: z.number().nullable().describe("Número de personas beneficiarias. null si no hay un dato con fuente."),
    fuente: z.string().nullable().describe("De dónde sale la cifra. null si no hay cifra."),
  }),
  objetivoGeneral: z.string().describe("El problema central expresado en positivo."),
  objetivosEspecificos: z.array(z.string()).describe("Uno por cada causa directa que se ataca."),
  alternativa: z.object({
    descripcion: z.string().describe("La alternativa de solución propuesta."),
    productos: z.array(z.string()).describe("Productos o entregables (sedes intervenidas, dotaciones, km de vía...)."),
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
  fuentes: z.array(fuenteSchema).describe("Cada dato con cifra o hecho verificable lleva su fuente aquí."),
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

export const salidaValidadorSchema = z.object({
  resumen: z.string().describe("Tu dictamen en 1 a 3 frases."),
  observaciones: z
    .array(
      z.object({
        aspecto: z.enum(Object.keys(ASPECTOS_VALIDACION) as [AspectoValidacion, ...AspectoValidacion[]]),
        severidad: z
          .enum(["alta", "media", "baja"])
          .describe("alta: la idea no puede seguir así (dato inventado, territorio o línea no elegible, problema mal planteado). media: hay que corregirlo antes de estructurar. baja: conviene mejorarlo."),
        detalle: z.string().describe("Qué está mal, citando la parte de la idea."),
        sugerencia: z.string().describe("Qué debe cambiar el ideador."),
      }),
    )
    .describe("Vacío si la idea está lista."),
});
