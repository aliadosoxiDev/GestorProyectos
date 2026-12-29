import { getToolName, isToolUIPart, type UIMessage, type UIMessageChunk } from "ai";
import { descripcionBusqueda } from "@/lib/descripcion-busqueda";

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
      case "editarDocumento":
        return "Cambiando el documento";
      case "generarExcel":
        return "Armando el Excel";
      case "generarLatex":
        return "Diseñando el documento";
      case "editarLatex":
        return "Corrigiendo el diseño";
      case "verDocumento":
        return "Mirando cómo quedó";
      case "calcular":
        return "Haciendo las cuentas";
      case "comparar_precios":
        return "Comparando precios";
      case "leer_pagina": {
        const url = texto(campo(entrada, "url"));
        return url && URL.canParse(url) ? `Leyendo ${new URL(url).hostname.replace(/^www\./, "")}` : "Leyendo una página";
      }
      case "web_search":
      case "buscar_web":
      case "consultar_datos_abiertos":
      case "consultar_inversion_publica":
      case "consultar_unspsc": {
        const consulta = descripcionBusqueda(getToolName(parte), entrada);
        return consulta ? `Buscando "${consulta}" en internet` : "Buscando en internet";
      }
      case "leerDocumentoGenerado":
        return "Revisando el documento";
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
      case "consultar_acuerdo_marco":
      case "consultar_precios_unitarios":
      case "consultar_honorarios": {
        const nombre = getToolName(parte);
        const detalle = descripcionBusqueda(nombre, entrada);
        return detalle ? `Consultando ${detalle}` : "Consultando precios de referencia";
      }
      default:
        return "Consultando una herramienta";
    }
  });
}
