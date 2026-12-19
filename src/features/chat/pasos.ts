import { getToolName, isToolUIPart, type UIMessage, type UIMessageChunk } from "ai";
import { normalizarNombre } from "@/features/proyectos/domain/organizar-expediente";

/** Lo que se guarda y se muestra cuando la respuesta termina sin haber escrito nada. */
export const MENSAJE_FALLIDO = "No pude terminar esta respuesta. Vuelve a enviar la pregunta.";

/**
 * El texto sin llamadas a herramientas escritas a mano. El modelo local, sin
 * herramientas disponibles, a veces escribe `<tool_call>…` en vez de
 * responder: eso no es respuesta y no se muestra. Quita también una llamada
 * sin cerrar, la que está llegando.
 */
export function sinLlamadasEscritas(texto: string): string {
  return texto.replace(/<tool_call>[\s\S]*?(<\/tool_call>|$)/g, "").trim();
}

const texto = (valor: unknown) => (typeof valor === "string" && valor.trim() ? valor.trim() : null);

function campo(objeto: unknown, clave: string): unknown {
  return objeto && typeof objeto === "object" ? (objeto as Record<string, unknown>)[clave] : undefined;
}

const HERRAMIENTAS_BIBLIOTECA = new Set(["buscarEnReferencia", "leerReferencia"]);

/** Las herramientas que leen el expediente del proyecto. */
export const HERRAMIENTAS_EXPEDIENTE = new Set([
  "buscarEnExpediente", "leerExpediente", "leerDocumentoExpediente", "leerTablasExpediente", "calcularTablasExpediente",
]);

/** Lo que se agrega a una respuesta que cita documentos del expediente sin haberlos consultado en el turno. */
export const AVISO_SIN_CONSULTA =
  "Respondí con el inventario del expediente, sin abrir los documentos en este turno. Si necesitas una cifra o un dato exacto, pídeme que lo verifique en el documento.";

const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{1,5}$/i, "");

/**
 * Los documentos del expediente que el texto cita entre corchetes. Con un
 * expediente grande Hugo solo ve el inventario: si cita un documento sin
 * haber consultado el expediente en el turno, la cifra no salió de ahí. En
 * diciembre de 2026 dio la matrícula de la matriz de 4 perfiles con pestaña
 * y filas, sin haberla abierto, y era otra. Con Claude no se puede exigir una
 * herramienta (con razonamiento el SDK pasa a `auto`), así que se avisa.
 */
export function documentosCitados(texto: string, documentos: readonly string[]): string[] {
  const citas = [...texto.matchAll(/\[([^\]\n]{3,300})\]/g)].map((m) => normalizarNombre(sinExtension(m[1].trim())));
  if (!citas.length) return [];
  return documentos.filter((d) => {
    const nombre = normalizarNombre(sinExtension(d));
    return nombre.length >= 3 && citas.some((c) => c === nombre || c.includes(nombre) || (c.length >= 8 && nombre.includes(c)));
  });
}

/** Si el mensaje consultó el expediente con alguna herramienta. */
export function consultoExpediente(mensaje: UIMessage): boolean {
  return mensaje.parts.some((p) => isToolUIPart(p) && HERRAMIENTAS_EXPEDIENTE.has(getToolName(p)));
}

/**
 * Agrega `AVISO_SIN_CONSULTA` al stream, antes de su fin, si la respuesta
 * cita documentos del expediente sin haber llamado una herramienta del
 * expediente. Así el aviso se ve mientras se responde, no solo al recargar.
 */
export function avisarSinConsulta(documentos: readonly string[]): TransformStream<UIMessageChunk, UIMessageChunk> {
  let texto = "";
  let consulto = false;
  return new TransformStream({
    transform(chunk, controlador) {
      if (chunk.type === "text-delta") texto += chunk.delta;
      if ((chunk.type === "tool-input-start" || chunk.type === "tool-input-available") && HERRAMIENTAS_EXPEDIENTE.has(chunk.toolName)) consulto = true;
      if (chunk.type === "finish" && !consulto && documentosCitados(texto, documentos).length) {
        const id = "aviso-sin-consulta";
        controlador.enqueue({ type: "text-start", id });
        controlador.enqueue({ type: "text-delta", id, delta: AVISO_SIN_CONSULTA });
        controlador.enqueue({ type: "text-end", id });
      }
      controlador.enqueue(chunk);
    },
  });
}

/**
 * Lo que se agrega cuando el último paso llegó al máximo de salida. La
 * respuesta o la llamada a una herramienta quedó a medias: un documento
 * pedido no se generó aunque Hugo haya dicho que lo preparaba.
 */
export const AVISO_RESPUESTA_CORTADA =
  "Mi respuesta superó el máximo de largo del modelo y quedó cortada. Si pediste un documento, no se generó. Pídemelo de nuevo con un esfuerzo menor o por partes.";

/** Agrega `AVISO_RESPUESTA_CORTADA` al stream, antes de su fin, si el turno terminó por el máximo de salida. */
export function avisarRespuestaCortada(): TransformStream<UIMessageChunk, UIMessageChunk> {
  return new TransformStream({
    transform(chunk, controlador) {
      if (chunk.type === "finish" && chunk.finishReason === "length") {
        const id = "aviso-respuesta-cortada";
        controlador.enqueue({ type: "text-start", id });
        controlador.enqueue({ type: "text-delta", id, delta: AVISO_RESPUESTA_CORTADA });
        controlador.enqueue({ type: "text-end", id });
      }
      controlador.enqueue(chunk);
    },
  });
}

/** El mensaje que se guarda con el aviso de respuesta cortada, igual que se mostró. */
export function conAvisoRespuestaCortada(mensaje: UIMessage): UIMessage {
  return { ...mensaje, parts: [...mensaje.parts, { type: "text", text: AVISO_RESPUESTA_CORTADA }] };
}

/** El mensaje que se guarda, con el mismo aviso que se mostró. */
export function conAvisoSinConsulta(mensaje: UIMessage, documentos: readonly string[]): UIMessage {
  const texto = mensaje.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
  if (consultoExpediente(mensaje) || !documentosCitados(texto, documentos).length) return mensaje;
  return { ...mensaje, parts: [...mensaje.parts, { type: "text", text: AVISO_SIN_CONSULTA }] };
}

/**
 * Hugo solo consultó la biblioteca en este turno, sin tocar la cartera ni el
 * expediente. Así el resumen dice dónde buscó de verdad.
 */
export function soloConsultoBiblioteca(mensaje: UIMessage | undefined): boolean {
  if (!mensaje || mensaje.role !== "assistant") return false;
  const herramientas = mensaje.parts.filter(isToolUIPart).map((parte) => getToolName(parte));
  return herramientas.length > 0 && herramientas.every((nombre) => HERRAMIENTAS_BIBLIOTECA.has(nombre));
}

/**
 * Qué está haciendo Hugo en cada llamada a una herramienta, para mostrarlo
 * mientras responde. Sin esto, una búsqueda larga en la biblioteca parece
 * un chat bloqueado.
 */
export function pasosDe(mensaje: UIMessage | undefined): string[] {
  if (!mensaje || mensaje.role !== "assistant") return [];
  return mensaje.parts.filter(isToolUIPart).map((parte) => {
    const entrada = parte.input;
    const salida = parte.state === "output-available" ? parte.output : undefined;
    switch (getToolName(parte)) {
      case "generarDocumento":
        return "Preparando el documento";
      case "buscarEnExpediente":
        return "Buscando en el expediente";
      case "leerExpediente": {
        const titulo = texto(campo(salida, "titulo"));
        return titulo ? `Leyendo ${titulo}` : "Leyendo un documento del expediente";
      }
      case "leerTablasExpediente": {
        const encabezado = texto(campo(entrada, "encabezado"));
        const documentos = texto(campo(entrada, "documentos"));
        return encabezado && documentos ? `Leyendo las tablas de "${encabezado}" en ${documentos}` : "Leyendo tablas del expediente";
      }
      case "calcularTablasExpediente": {
        const documentos = texto(campo(entrada, "documentos"));
        return documentos ? `Calculando sobre las tablas de ${documentos}` : "Calculando sobre tablas del expediente";
      }
      case "leerDocumentoExpediente": {
        const documento = texto(campo(salida, "documento")) ?? texto(campo(entrada, "documento"));
        return documento ? `Leyendo ${documento}` : "Leyendo un documento del expediente";
      }
      case "buscarEnReferencia": {
        const consulta = texto(campo(entrada, "consulta"));
        return consulta ? `Buscando "${consulta}" en la biblioteca` : "Buscando en la biblioteca";
      }
      case "leerReferencia": {
        const titulo = texto(campo(salida, "titulo")) ?? texto(campo(entrada, "documento"));
        return titulo ? `Leyendo ${titulo}` : "Leyendo la biblioteca";
      }
      case "consultarProyecto":
        return "Consultando el detalle de un proyecto";
      case "proponerAccionEtapa":
        return "Preparando acción para el agente de la etapa";
      case "queFalta":
        return "Revisando qué le falta al proyecto";
      default:
        return "Consultando una herramienta";
    }
  });
}
