import { getToolName, isToolUIPart, type UIMessage } from "ai";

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
      default:
        return "Consultando una herramienta";
    }
  });
}
