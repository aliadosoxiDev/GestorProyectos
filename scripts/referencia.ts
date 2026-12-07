/**
 * Lógica de la biblioteca de referencia, sin archivos ni red: el manifiesto,
 * los identificadores y cómo se parte un documento en secciones. La usa
 * `scripts/referencia-extraer.ts`.
 */
import { z } from "zod";

export const TIPOS_REFERENCIA = ["normativa", "lista", "plantilla", "ejemplo"] as const;
export const USOS_REFERENCIA = ["evaluador", "formulador", "chat", "ideador"] as const;
/** Los valores del enum `modalidad` de la base de datos. */
export const MODALIDADES_REFERENCIA = ["oxi_reconstruccion", "oxi_tradicional"] as const;
/** Los valores de los enums `opcion_vinculacion` y `fase_proyecto`. */
export const OPCIONES_REFERENCIA = ["fiducia", "convenio"] as const;
export const FASES_REFERENCIA = ["prefactibilidad", "factibilidad"] as const;

/** Cómo se parte un documento largo. Hoy solo el Anexo 1, por línea de inversión. */
export const PARTICIONES = ["lineas-inversion"] as const;

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const fuentesSchema = z.object({
  fuentes: z
    .array(
      z.object({
        archivo: z.string().min(1),
        id: z.string().regex(ID, "Usa minúsculas, dígitos y guiones"),
        titulo: z.string().min(1),
        tipo: z.enum(TIPOS_REFERENCIA),
        version: z.string().nullable(),
        usos: z.array(z.enum(USOS_REFERENCIA)).min(1),
        /** Modalidades a las que aplica. Sin el campo, a todas. */
        modalidades: z.array(z.enum(MODALIDADES_REFERENCIA)).min(1).optional(),
        /** Opciones de vinculación a las que aplica (las listas de la ART son de una). Sin el campo, a todas. */
        opciones: z.array(z.enum(OPCIONES_REFERENCIA)).min(1).optional(),
        /** Fases a las que aplica. Sin el campo, a todas. */
        fases: z.array(z.enum(FASES_REFERENCIA)).min(1).optional(),
        descripcion: z.string().min(1),
        partir: z.enum(PARTICIONES).optional(),
        /** False para dejarlo fuera del repositorio, con `motivo`. */
        incluir: z.boolean().default(true),
        motivo: z.string().optional(),
      }),
    )
    .superRefine((fuentes, ctx) => {
      const vistos = new Set<string>();
      for (const [i, f] of fuentes.entries()) {
        if (vistos.has(f.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: `id repetido: ${f.id}` });
        vistos.add(f.id);
        if (!f.incluir && !f.motivo) {
          ctx.addIssue({ code: "custom", path: [i, "motivo"], message: "Un archivo excluido explica por qué" });
        }
      }
    }),
});

export type Fuente = z.infer<typeof fuentesSchema>["fuentes"][number];

/** "Agua potable, alcantarillado y saneamiento básico" → "agua-potable-alcantarillado-y-saneamiento-basico". */
export function slug(texto: string, max = 60): string {
  const limpio = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (limpio.length <= max) return limpio;
  const corte = limpio.lastIndexOf("-", max);
  return limpio.slice(0, corte > 0 ? corte : max);
}

export type Seccion = {
  id: string;
  titulo: string;
  /** Primera y última página (las marcas `[Página N]` del texto del PDF). */
  paginas: [number, number];
  texto: string;
};

const MARCA_PAGINA = /^\[Página (\d+)\]$/;
/** Título de una línea de inversión en el cuerpo. En la tabla de contenido lleva `___ página`. */
const TITULO_LINEA = /^(\d{1,2})\.\s*L[ÍI]NEA DE INVERSI[ÓO]N\b/;
const ES_TOC = /_{2,}|\.{5,}/;
/** Un título sigue en la línea siguiente mientras esta no tenga minúsculas. */
const SIN_MINUSCULAS = /^[^a-záéíóúñü]+$/;

/**
 * Parte el Anexo 1 por línea de inversión. La primera sección es la portada y
 * la tabla de contenido. Cada sección empieza con su marca de página, para
 * que el modelo pueda citarla. Lanza si las líneas no van en orden 1, 2, 3...:
 * si una versión nueva del anexo cambia el formato, alguien tiene que mirarla.
 */
export function partirPorLineasDeInversion(texto: string): Seccion[] {
  const lineas = texto.split("\n");
  const inicios: Array<{ linea: number; numero: number; titulo: string }> = [];
  /** Títulos de la tabla de contenido: vienen limpios, sin el texto que sigue al título en el cuerpo. */
  const enContenido = new Map<number, string>();
  for (const [i, linea] of lineas.entries()) {
    const m = TITULO_LINEA.exec(linea.trim());
    if (!m) continue;
    const partes = [linea.trim()];
    for (let j = i + 1; j < lineas.length; j++) {
      const siguiente = lineas[j].trim();
      if (!SIN_MINUSCULAS.test(siguiente) || MARCA_PAGINA.test(siguiente) || TITULO_LINEA.test(siguiente)) break;
      partes.push(siguiente);
    }
    const titulo = partes.join(" ").replace(/\s+/g, " ");
    // En la tabla de contenido el título termina en `___ página`, a veces en la línea siguiente.
    if (ES_TOC.test(titulo)) {
      enContenido.set(Number(m[1]), titulo.replace(/\s*(_{2,}|\.{5,}).*$/, ""));
      continue;
    }
    inicios.push({ linea: i, numero: Number(m[1]), titulo });
  }
  if (inicios.length === 0) throw new Error("No se encontró ninguna línea de inversión");
  for (const [i, inicio] of inicios.entries()) {
    if (inicio.numero !== i + 1) {
      throw new Error(`Las líneas de inversión no van en orden: se esperaba la ${i + 1} y llegó "${inicio.titulo}"`);
    }
  }

  // Página en la que está cada línea del texto.
  const paginaDe: number[] = [];
  let pagina = 1;
  for (const linea of lineas) {
    const m = MARCA_PAGINA.exec(linea.trim());
    if (m) pagina = Number(m[1]);
    paginaDe.push(pagina);
  }

  // Si la línea anterior al título es su marca de página, la sección empieza ahí.
  const desdeDe = (linea: number) => (linea > 0 && MARCA_PAGINA.test(lineas[linea - 1].trim()) ? linea - 1 : linea);
  const cortes = [0, ...inicios.map((x) => desdeDe(x.linea)), lineas.length];
  return cortes.slice(0, -1).map((desde, i) => {
    const hasta = cortes[i + 1];
    let cuerpo = lineas.slice(desde, hasta);
    if (!MARCA_PAGINA.test(cuerpo[0]?.trim() ?? "")) cuerpo = [`[Página ${paginaDe[desde]}]`, ...cuerpo];
    const paginas: [number, number] = [paginaDe[desde], paginaDe[Math.max(desde, hasta - 1)]];
    const texto = cuerpo.join("\n").trim();
    if (i === 0) return { id: "00-portada-y-contenido", titulo: "Portada y tabla de contenido", paginas, texto };
    const { numero } = inicios[i - 1];
    const titulo = enContenido.get(numero) ?? inicios[i - 1].titulo;
    const tema = titulo.replace(/^\d{1,2}\.\s*L[ÍI]NEA DE INVERSI[ÓO]N\s+((EN|DE)\s+)?/i, "");
    return {
      id: `${String(numero).padStart(2, "0")}-${slug(tema)}`,
      titulo: titulo.replace(/^(\d{1,2})\.\s*/, "$1. "),
      paginas,
      texto,
    };
  });
}
