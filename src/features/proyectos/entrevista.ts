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

const cambioSchema = z.object({
  campo: z.enum(CAMPOS_LECTURA).exclude(["descripcion"]),
  valor: z.string(),
  sugerido: z.boolean(),
});

export const respuestaSchema = z.object({
  texto: z.string(),
  opciones: z.array(z.string()),
  estado: z.enum(ESTADOS_INICIALES).nullable(),
  origen: z.enum(ORIGENES).nullable(),
  formuladoPor: z.string().nullable(),
  descripcion: z.string(),
  cambios: z.array(cambioSchema),
});
export type Respuesta = z.infer<typeof respuestaSchema>;

/**
 * Etapa con el nombre que ve la persona. El estado `expediente` se llama
 * Estructuración en la interfaz, y con ese identificador el modelo devolvía
 * `ideacion` aunque escribiera "sigue en estructuración".
 */
const ETAPA_A_ESTADO = {
  ideacion: "ideacion",
  estructuracion: "expediente",
  formulacion: "en_formulacion",
} as const satisfies Record<string, (typeof ESTADOS_INICIALES)[number]>;
const ETAPAS = Object.keys(ETAPA_A_ESTADO) as (keyof typeof ETAPA_A_ESTADO)[];

/** Lo que escribe el modelo. Las claves van en este orden en el JSON: `cambios` queda al final. */
export const salidaHugoSchema = z.object({
  texto: z.string(),
  opciones: z.array(z.string()),
  etapa: z.enum(ETAPAS).nullable().describe("null mientras la persona no haya dicho en qué etapa va"),
  origen: z.enum(ORIGENES).nullable(),
  formuladoPor: z.string().nullable(),
  descripcion: z.string().describe("Descripción completa y actualizada para guardar. Incluye el problema, la población y un párrafo de alcance con lo incluido y excluido. Si no hay información, cadena vacía."),
  cambios: z.array(cambioSchema).describe("Solo los campos que cambian en este turno, cada uno una vez"),
});
export type SalidaHugo = z.infer<typeof salidaHugoSchema>;

/** Traduce la etapa y deja un cambio por campo: el primero, sin valores vacíos. */
export function respuestaDeSalida({ etapa, cambios, ...resto }: SalidaHugo): Respuesta {
  const vistos = new Set<string>();
  return {
    ...resto,
    estado: etapa ? ETAPA_A_ESTADO[etapa] : null,
    cambios: cambios.filter((c) => {
      if (!c.valor.trim() || vistos.has(c.campo)) return false;
      vistos.add(c.campo);
      return true;
    }),
  };
}

/**
 * Rescata una salida que se cortó en el tope de tokens. Solo sirve si el corte
 * cayó dentro de `cambios`, que va al final: así el texto y la descripción
 * están completos. El último cambio puede venir truncado y se descarta.
 */
export function salidaCortada(parcial: unknown): SalidaHugo | null {
  if (!parcial || typeof parcial !== "object" || !Array.isArray((parcial as { cambios?: unknown }).cambios)) return null;
  const { cambios, ...resto } = parcial as { cambios: unknown[] };
  const cabecera = salidaHugoSchema.omit({ cambios: true }).safeParse(resto);
  if (!cabecera.success || !cabecera.data.texto.trim()) return null;
  return {
    ...cabecera.data,
    cambios: cambios.slice(0, -1).flatMap((c) => {
      const cambio = cambioSchema.safeParse(c);
      return cambio.success ? [cambio.data] : [];
    }),
  };
}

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
