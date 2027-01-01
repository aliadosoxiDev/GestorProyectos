import "server-only";
import type { ServerContext } from "@modelcontextprotocol/server";
import type { Tool } from "ai";
import { z } from "zod";
import { buscarProyectosPorReferencia } from "@/features/chat/data/buscar-proyectos-por-referencia";

export type HerramientaMcp = {
  nombre: string;
  /** Cómo la ve la persona en Claude. */
  titulo: string;
  descripcion: string;
  esquema: z.ZodObject;
  /** Consulta un servicio de afuera (SECOP II, Drive). */
  externa?: boolean;
  /** Guarda algo en el proyecto. Sin esto, solo lee. */
  escribe?: boolean;
  /** Repetir la misma llamada no crea nada nuevo. Las de solo lectura lo son por defecto. */
  idempotente?: boolean;
  /** `usuarioId` es quien conectó Claude: queda como autor de lo que guarde. */
  ejecutar: (entrada: Record<string, unknown>, usuarioId: string, ctx?: ServerContext) => Promise<unknown>;
};

/** Una herramienta de Hugo por fuera de un turno: no recibe mensajes ni contexto. */
export async function correr(herramienta: Tool | undefined, entrada: unknown): Promise<unknown> {
  if (!herramienta?.execute) throw new Error("La herramienta no existe o no se puede ejecutar.");
  return herramienta.execute(entrada, { toolCallId: "mcp", messages: [], context: undefined });
}

export function esquemaDe(herramienta: Tool): z.ZodObject {
  if (!(herramienta.inputSchema instanceof z.ZodObject)) throw new Error("El esquema de la herramienta no es un objeto de Zod.");
  return herramienta.inputSchema;
}

const CAMPO_PROYECTO = {
  proyecto: z.string().trim().min(1).max(500).describe("El código BPIN o el ID MGA del proyecto, o su nombre, tal como salen en verCartera."),
};

type Elegido = { id: string; nombre: string } | { error: string; candidatos?: unknown[] };

export const DESAPARECIO = { error: "El proyecto ya no existe." };

/** El proyecto que nombró Claude. Si la referencia es ambigua, los candidatos para que pregunte. */
async function elegirProyecto(referencia: string): Promise<Elegido> {
  const [unico, ...otros] = await buscarProyectosPorReferencia(referencia);
  if (!unico) return { error: "No hay un proyecto con ese código o nombre. Búscalo con verCartera." };
  if (otros.length > 0) {
    return {
      error: "Esa referencia coincide con varios proyectos. Pregunta a cuál se refiere o usa su código.",
      candidatos: [unico, ...otros].map(({ nombre, bpin, idMga, entidad }) => ({ nombre, bpin, idMga, entidad })),
    };
  }
  return { id: unico.id, nombre: unico.nombre };
}

/** Una consulta sobre un proyecto, que se resuelve por su nombre o código en cada llamada. */
export function deProyecto(
  datos: Pick<HerramientaMcp, "nombre" | "titulo" | "descripcion" | "escribe" | "idempotente" | "externa"> & { esquema?: z.ZodObject },
  ejecutar: (proyectoId: string, entrada: Record<string, unknown>, usuarioId: string, ctx?: ServerContext) => Promise<unknown>,
): HerramientaMcp {
  return {
    ...datos,
    esquema: z.object({ ...CAMPO_PROYECTO, ...datos.esquema?.shape }),
    ejecutar: async ({ proyecto, ...entrada }, usuarioId, ctx) => {
      const elegido = await elegirProyecto(proyecto as string);
      return "error" in elegido ? elegido : ejecutar(elegido.id, entrada, usuarioId, ctx);
    },
  };
}

/** Cuánto trae cada tramo: cabe en el tope de `comoTexto` con su aviso. */
export const TRAMO = 120_000;

/** Un resultado que puede no caber en una respuesta: se lee completo por tramos, con `desde`. */
export function porTramos(h: HerramientaMcp): HerramientaMcp {
  return {
    ...h,
    esquema: z.object({ ...h.esquema.shape, desde: z.number().int().min(0).optional().describe("Carácter desde el que sigue, si la respuesta anterior avisó que falta texto.") }),
    ejecutar: async ({ desde, ...entrada }, usuarioId, ctx) => {
      const resultado = await h.ejecutar(entrada, usuarioId, ctx);
      const texto = typeof resultado === "string" ? resultado : JSON.stringify(resultado);
      const inicio = (desde as number | undefined) ?? 0;
      if (inicio === 0 && texto.length <= TRAMO) return resultado;
      if (inicio >= texto.length) return { error: `No hay más texto: son ${texto.length} caracteres.` };
      const fin = Math.min(inicio + TRAMO, texto.length);
      const falta = fin < texto.length ? ` Falta texto: sigue con desde=${fin} antes de afirmar que algo no está.` : " Es el final.";
      return `[Caracteres ${inicio} a ${fin} de ${texto.length}.${falta}]\n${texto.slice(inicio, fin)}`;
    },
  };
}
