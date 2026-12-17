import { channel } from "inngest/realtime";
import { z } from "zod";
import { ORIGENES } from "@/features/catalogos/origenes";
import { ESTADOS_INICIALES } from "./domain/estados";
import { CAMPOS_LECTURA, normalizarCampo, type CampoLectura, type ValorLectura } from "./lectura-expediente";

export const mensajeSchema = z.object({
  autor: z.enum(["hugo", "usuario"]),
  texto: z.string().trim().min(1).max(2500),
  opciones: z.array(z.string().max(100)).max(4).optional(),
});
export type Mensaje = z.infer<typeof mensajeSchema>;

export const turnoSchema = z.object({
  id: z.uuid(),
  modo: z.enum(["idea", "expediente"]),
  ficha: z.string().max(30000),
  mensajes: z.array(mensajeSchema).max(20),
  lectura: z.boolean(),
});
export type Turno = z.infer<typeof turnoSchema>;

export const respuestaSchema = z.object({
  texto: z.string(),
  opciones: z.array(z.string()),
  estado: z.enum(ESTADOS_INICIALES).nullable(),
  origen: z.enum(ORIGENES).nullable(),
  formuladoPor: z.string().nullable(),
  descripcion: z.string().describe("Descripción completa y actualizada para guardar. Incluye el problema, la población y un párrafo de alcance con lo incluido y excluido. Si no hay información, cadena vacía."),
  cambios: z.array(z.object({
    campo: z.enum(CAMPOS_LECTURA).exclude(["descripcion"]),
    valor: z.string(),
    sugerido: z.boolean(),
  })),
});
export type Respuesta = z.infer<typeof respuestaSchema>;

/** En borradores antiguos el nombre puede estar solo en la conversación. Se ofrece para confirmación manual. */
export function nombreEnConversacion(mensajes: Mensaje[]) {
  for (const mensaje of mensajes.slice(-20).reverse()) {
    if (mensaje.autor !== "hugo") continue;
    const citado = mensaje.texto.match(/\bnombre\b[^"“«.!?\n]{0,55}["“«]([^"”»\n]{3,300})["”»]/iu);
    const nombre = citado?.[1].trim();
    if (nombre && nombre.length >= 3) return nombre;
  }
}

/** También filtra sugerencias de borradores anteriores. */
export function sugerenciasBreves(opciones: string[]) {
  const limpias = opciones.map((o) => o.trim()).filter((o) =>
    o && o.length <= 56 && !/[^\p{Script=Latin}\p{Mark}\p{Number}\p{Punctuation}\p{Zs}%$+]|[—–;·]/u.test(o));
  return [...new Set(limpias)].slice(0, 3);
}

/** Conserva una sola pregunta y descarta opciones ambiguas si el modelo mezcló temas. */
export function mensajeDeHugo({ texto, opciones }: Pick<Respuesta, "texto" | "opciones">): Mensaje {
  const limpio = texto.replace(/\s*[—–;·]\s*/g, ", ").trim();
  const fin = limpio.indexOf("?");
  const varias = fin >= 0 && limpio.indexOf("?", fin + 1) >= 0;
  return {
    autor: "hugo",
    texto: limpio.slice(0, varias ? Math.min(fin + 1, 2500) : 2500),
    opciones: varias ? [] : sugerenciasBreves(opciones),
  };
}

export const canalEntrevista = channel({
  name: (usuarioId: string, id: string) => `entrevista:${usuarioId}:${id}`,
  topics: { resultado: { schema: z.object({ respuesta: respuestaSchema.nullable() }) } },
});

/** El departamento se resuelve antes que los municipios, incluso si Hugo los envía al revés. */
export function aplicarCambios(
  { cambios, descripcion }: Pick<Respuesta, "cambios" | "descripcion">,
  departamento: () => string,
  aplicar: (campo: CampoLectura, valor: ValorLectura, fuente: string) => void,
) {
  for (const campo of CAMPOS_LECTURA) {
    const cambio = campo === "descripcion"
      ? { valor: descripcion, sugerido: false }
      : cambios.find((c) => c.campo === campo);
    if (!cambio) continue;
    const entrada = campo === "municipios" ? cambio.valor.split(",") : cambio.valor;
    const valor = normalizarCampo(campo, entrada, { departamento: departamento() });
    if (valor) aplicar(campo, valor, cambio.sugerido ? "Sugerencia de Hugo" : "Tu respuesta");
  }
}
