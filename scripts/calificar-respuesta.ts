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
        /** Lo que ya se había hablado en el mismo chat, para medir si Hugo sigue el hilo. */
        previos: z.array(z.object({ de: z.enum(["equipo", "hugo"]), texto: z.string().min(1) })).default([]),
        /** Lo que una respuesta correcta debe traer: cifras, nombres de sedes o municipios. */
        debeIncluir: z.array(esperado).default([]),
        /** Lo que debe estar en los primeros `INICIO_RESPUESTA` caracteres: la respuesta, antes del detalle. */
        alInicio: z.array(esperado).default([]),
        /** Lo que delata un error conocido, como "en blanco" para tablas que sí tienen datos. */
        noDebeIncluir: z.array(z.string().min(1)).default([]),
        /** En Ideación, qué debe hacer Hugo: solo contestar, cambiar la ficha, proponer rehacer la idea o proponer aprobarla. */
        debeHacer: z.enum(["respuesta", "edicion", "ajuste", "aprobar"]).optional(),
        /** Herramientas que el turno debe usar. Una lista dentro de la lista son alternativas, y basta una. */
        debeUsar: z.array(esperado).default([]),
        /** Herramientas que no debe intentar: las que no sirven en el estado del proyecto o no se pidieron. */
        noDebeUsar: z.array(z.string().min(1)).default([]),
        /** En Ideación, mide como si la idea siguiera en revisión aunque ya esté aprobada. No cambia nada guardado. */
        enRevision: z.boolean().default(false),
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

/** Hasta dónde llega el inicio de una respuesta: el primer párrafo y poco más. */
export const INICIO_RESPUESTA = 400;

const ausentes = (texto: string, esperados: PreguntaChat["debeIncluir"]) =>
  esperados
    .map((e) => (Array.isArray(e) ? e : [e]))
    .filter((formas) => !formas.some((f) => contieneTermino(texto, f)))
    .map((formas) => formas.join(" o "));

export function calificar(
  respuesta: string,
  pregunta: Pick<PreguntaChat, "debeIncluir" | "noDebeIncluir"> & Partial<Pick<PreguntaChat, "alInicio" | "debeHacer" | "debeUsar" | "noDebeUsar">>,
  hecho?: PreguntaChat["debeHacer"],
  usadas: readonly string[] = [],
): Calificacion {
  const faltantes = [
    ...ausentes(respuesta, pregunta.debeIncluir),
    ...ausentes(respuesta.slice(0, INICIO_RESPUESTA), pregunta.alInicio ?? []).map((f) => `al inicio: ${f}`),
    ...(pregunta.debeHacer && pregunta.debeHacer !== hecho ? [`hacer ${pregunta.debeHacer} (hizo ${hecho ?? "nada"})`] : []),
    ...(pregunta.debeUsar ?? [])
      .map((e) => (Array.isArray(e) ? e : [e]))
      .filter((formas) => !formas.some((f) => usadas.includes(f)))
      .map((formas) => `usar ${formas.join(" o ")}`),
  ];
  const sobrantes = [
    ...pregunta.noDebeIncluir.filter((p) => contieneTermino(respuesta, p)),
    ...(pregunta.noDebeUsar ?? []).filter((h) => usadas.includes(h)).map((h) => `usar ${h}`),
  ];
  return { correcta: faltantes.length === 0 && sobrantes.length === 0, faltantes, sobrantes };
}
