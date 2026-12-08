import { z } from "zod";
import { GRUPOS, IDS_CAPITULOS, type Grupo } from "./capitulos";

/** Lo que pide la persona al lanzar una formulación o al pedir ajustes. */
const indicaciones = z.string().trim().max(3000);

export const solicitudFormulacionSchema = z.object({
  proyectoId: z.uuid(),
  indicaciones: indicaciones.nullable(),
});

/** Decisión humana sobre el documento. Pedir ajustes exige decir cuáles. */
export const revisionFormulacionSchema = z.discriminatedUnion("aprobada", [
  z.object({ formulacionId: z.uuid(), aprobada: z.literal(true), comentario: indicaciones.nullable() }),
  z.object({ formulacionId: z.uuid(), aprobada: z.literal(false), comentario: indicaciones.min(1, "Di qué ajustar") }),
]);

/* -------------------------------------------------------------------------- */
/*                           Salida del formulador                             */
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

/** Salida de una llamada al formulador: los capítulos de su grupo y lo que no pudo sustentar. */
export function salidaGrupoSchema(grupo: Grupo) {
  const capitulo = z.object({
    id: z.enum(grupo.capitulos as unknown as [string, ...string[]]),
    bloques: z.array(bloqueSchema).describe("Texto del capítulo antes de su primer apartado. Puede ir vacío."),
    apartados: z.array(apartadoSchema),
  });
  const base = {
    capitulos: z.array(capitulo).describe(`Un elemento por capítulo, en este orden: ${grupo.capitulos.join(", ")}.`),
    vacios: z.array(z.string()).describe("Datos que no encontraste con una fuente y que el equipo debe conseguir."),
  };
  if (grupo.id !== GRUPOS[0].id) return z.object(base);
  return z.object({
    ...base,
    nombreCorto: texto(
      "Abreviatura del nombre del proyecto en menos de 60 caracteres, para el encabezado de las páginas. La propones tú a partir del nombre: no es un dato por confirmar.",
    ),
    duracionMeses: z.number().int().nullable().describe("Duración del proyecto en meses según las fuentes. null si no hay base."),
    arbolProblemas: arbolSchema,
    arbolObjetivos: arbolSchema.describe("El árbol de problemas en positivo: cada causa se vuelve un medio y cada efecto un fin."),
  });
}

export type SalidaGrupo = {
  capitulos: { id: string; bloques: z.infer<typeof bloqueSchema>[]; apartados: z.infer<typeof apartadoSchema>[] }[];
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
