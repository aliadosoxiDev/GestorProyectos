/**
 * Califica una respuesta del chat contra lo que se sabe del expediente. Pura,
 * para poder probarla; la usa `scripts/evaluar-chat.ts`.
 */
import { z } from "zod";

/** Un dato esperado: un texto, o varias formas de decirlo (basta una). */
const esperado = z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]);

export const casosChat = z.object({
  proyectoId: z.uuid(),
  preguntas: z
    .array(
      z.object({
        id: z.string().min(1),
        pregunta: z.string().min(1),
        /** Lo que una respuesta correcta debe traer: cifras, nombres de sedes o municipios. */
        debeIncluir: z.array(esperado).default([]),
        /** Lo que delata un error conocido, como "en blanco" para tablas que sí tienen datos. */
        noDebeIncluir: z.array(z.string().min(1)).default([]),
        /** Qué se quiere medir y de dónde sale la respuesta correcta, para quien lea el reporte. */
        nota: z.string().optional(),
      }),
    )
    .min(1),
});

export type CasosChat = z.infer<typeof casosChat>;
export type PreguntaChat = CasosChat["preguntas"][number];

/** Sin mayúsculas, tildes ni espacios repetidos. */
export const plano = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Si el texto contiene el término como palabra completa: "23" no aparece en
 * "123" ni en "2.023", y "Apía" sí en "APIA:".
 */
export function contieneTermino(texto: string, termino: string): boolean {
  const buscado = plano(termino);
  if (!buscado) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapar(buscado)}(?![\\p{L}\\p{N}]|[.,]\\d)`, "u").test(plano(texto));
}

export type Calificacion = {
  correcta: boolean;
  /** Los esperados que no aparecen, cada uno con sus formas separadas por " o ". */
  faltantes: string[];
  /** Los prohibidos que aparecen. */
  sobrantes: string[];
};

export function calificar(respuesta: string, pregunta: Pick<PreguntaChat, "debeIncluir" | "noDebeIncluir">): Calificacion {
  const faltantes = pregunta.debeIncluir
    .map((e) => (Array.isArray(e) ? e : [e]))
    .filter((formas) => !formas.some((f) => contieneTermino(respuesta, f)))
    .map((formas) => formas.join(" o "));
  const sobrantes = pregunta.noDebeIncluir.filter((p) => contieneTermino(respuesta, p));
  return { correcta: faltantes.length === 0 && sobrantes.length === 0, faltantes, sobrantes };
}
