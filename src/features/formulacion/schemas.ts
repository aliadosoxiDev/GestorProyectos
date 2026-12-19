import { z } from "zod";
import type { CapituloDocumento } from "@/db/schema";
import { GRUPOS, IDS_CAPITULOS, type Grupo } from "./domain/capitulos";

/** Lo que pide la persona al lanzar una formulación o al pedir ajustes. */
const indicaciones = z.string().trim().max(3000);

export const solicitudFormulacionSchema = z.object({
  proyectoId: z.uuid(),
  indicaciones: indicaciones.nullable(),
});

/** Decisión humana sobre el documento. Pedir ajustes exige decir cuáles. */
export const revisionFormulacionSchema = z.discriminatedUnion("aprobada", [
  z.object({ formulacionId: z.uuid(), aprobada: z.literal(true), edicionRevisada: z.int().nonnegative(), comentario: indicaciones.nullable() }),
  z.object({ formulacionId: z.uuid(), aprobada: z.literal(false), comentario: indicaciones.min(1, "Di qué ajustar") }),
]);

/** Reintentar el PDF que no se pudo volver a armar después de un cambio de Hugo. */
export const rearmarPdfSchema = z.object({ proyectoId: z.uuid(), formulacionId: z.uuid() });

/* -------------------------------------------------------------------------- */
/*                           Salida del formulador                            */
/* -------------------------------------------------------------------------- */

const texto = (descripcion: string) => z.string().describe(descripcion);

const bloqueSchema = z.union([
  z.object({
    tipo: z.literal("parrafo"),
    texto: texto(
      "Un párrafo en texto plano, sin LaTeX ni Markdown. Para resaltar una frase corta puedes encerrarla en **dobles asteriscos**.",
    ),
  }),
  z.object({
    tipo: z.literal("lista"),
    items: z.array(z.string()).describe("Elementos de una lista con viñetas, en texto plano."),
  }),
  z.object({
    tipo: z.literal("tabla"),
    titulo: texto("Título de la tabla, sin numerar: la numeración la pone el documento."),
    columnas: z.array(z.string()).describe("Encabezados, de 2 a 6 columnas."),
    filas: z.array(z.array(z.string())).describe("Cada fila con tantas celdas como columnas. Cifras con separador de miles colombiano (1.234.567,89)."),
    fuente: texto("De dónde salen los datos: nombre exacto del documento, URL o 'Elaboración propia'."),
  }),
  z.object({
    tipo: z.literal("arbol"),
    cual: z.enum(["problemas", "objetivos"]).describe("Dónde va el árbol de problemas o el de objetivos."),
  }),
]);

const apartadoSchema = z.object({
  nivel: z.union([z.literal(2), z.literal(3), z.literal(4)]).describe("2 para x.y, 3 para x.y.z, 4 para x.y.z.w."),
  titulo: texto("Título del apartado, sin numerar."),
  bloques: z.array(bloqueSchema),
});

const ramaSchema = z.object({
  texto: texto("Causa o efecto directo (o medio o fin directo), en una frase corta."),
  hijos: z.array(z.string()).describe("Sus causas o efectos indirectos, de 0 a 3, en frases cortas."),
});

const arbolSchema = z.object({
  centro: texto("Problema central o, en el árbol de objetivos, el objetivo general."),
  efectos: z
    .array(ramaSchema)
    .describe("Consecuencias del problema central, de 2 a 4. En el árbol de objetivos, los fines. Van arriba del centro."),
  causas: z
    .array(ramaSchema)
    .describe("Lo que origina el problema central, de 2 a 4. En el árbol de objetivos, los medios. Van abajo del centro."),
});

/**
 * Salida de una llamada al formulador. Es la misma para todos los grupos a
 * propósito: Anthropic le pasa el esquema al modelo como un prompt de sistema
 * adicional, y un esquema distinto por grupo invalida el caché del contexto
 * entre grupos. Lo que es de cada grupo lo deja `salidaDelGrupo`.
 */
export const salidaFormuladorSchema = z.object({
  capitulos: z
    .array(
      z.object({
        id: z.enum(IDS_CAPITULOS),
        bloques: z.array(bloqueSchema).describe("Texto del capítulo antes de su primer apartado. Puede ir vacío."),
        apartados: z.array(apartadoSchema),
      }),
    )
    .describe("Un elemento por cada capítulo que te piden en la tarea, en ese orden. Ninguno más."),
  vacios: z.array(z.string()).describe("Datos que no encontraste con una fuente y que el equipo debe conseguir."),
  nombreCorto: z
    .string()
    .nullable()
    .describe(
      "Solo si la tarea lo pide: abreviatura del nombre del proyecto en menos de 60 caracteres, para el encabezado de las páginas. La propones tú a partir del nombre: no es un dato por confirmar. Si no lo pide, null.",
    ),
  duracionMeses: z
    .number()
    .int()
    .nullable()
    .describe("Solo si la tarea lo pide: duración del proyecto en meses según las fuentes, o null si no hay base. Si no lo pide, null."),
  arbolProblemas: arbolSchema.nullable().describe("Solo si la tarea lo pide. Si no, null."),
  arbolObjetivos: arbolSchema
    .nullable()
    .describe("Solo si la tarea lo pide: el árbol de problemas en positivo, cada causa se vuelve un medio y cada efecto un fin. Si no, null."),
});

export type SalidaFormulador = z.infer<typeof salidaFormuladorSchema>;

/**
 * Lo que le toca a un grupo de la salida del formulador: sus capítulos y, en
 * el planteamiento, los datos generales y los árboles. Un capítulo de otro
 * grupo se descarta, porque lo redacta ese grupo.
 */
export function salidaDelGrupo(salida: SalidaFormulador, grupo: Grupo): SalidaGrupo {
  const ids = grupo.capitulos as readonly string[];
  const base: SalidaGrupo = { capitulos: salida.capitulos.filter((c) => ids.includes(c.id)), vacios: salida.vacios };
  if (grupo.id !== GRUPOS[0].id) return base;
  return {
    ...base,
    nombreCorto: salida.nombreCorto ?? "",
    duracionMeses: salida.duracionMeses,
    ...(salida.arbolProblemas && { arbolProblemas: salida.arbolProblemas }),
    ...(salida.arbolObjetivos && { arbolObjetivos: salida.arbolObjetivos }),
  };
}

/** Los capítulos llevan los bloques del documento: además de lo que escribe el formulador, las vistas que pone el código (`conVistas`). */
export type SalidaGrupo = {
  capitulos: CapituloDocumento[];
  vacios: string[];
  nombreCorto?: string;
  duracionMeses?: number | null;
  arbolProblemas?: z.infer<typeof arbolSchema>;
  arbolObjetivos?: z.infer<typeof arbolSchema>;
};

/* -------------------------------------------------------------------------- */
/*                            Salida del validador                             */
/* -------------------------------------------------------------------------- */

export const salidaValidadorSchema = z.object({
  resumen: z.string().describe("Tu dictamen en 1 a 3 frases."),
  observaciones: z
    .array(
      z.object({
        capitulo: z.enum([...IDS_CAPITULOS, "general"]).describe("Capítulo que hay que corregir, o general si toca a todo el documento."),
        severidad: z
          .enum(["alta", "media", "baja"])
          .describe(
            "alta: el documento no puede radicarse así (dato inventado, incoherencia entre problema, objetivos y alternativa, cifras que se contradicen, algo que la modalidad no financia). media: hay que corregirlo antes de radicar. baja: conviene mejorarlo.",
          ),
        detalle: z.string().describe("Qué está mal, citando la parte del documento."),
        sugerencia: z.string().describe("Qué debe cambiar el formulador."),
      }),
    )
    .describe("Vacío si el documento está listo."),
});
