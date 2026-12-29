import "server-only";
import type { ModelMessage } from "ai";
import { env } from "@/env";

/** Lo que se le agrega a las instrucciones en el último paso. */
export const CIERRE = `

Ya no puedes usar herramientas en este turno. Responde ahora con lo que leíste: di qué encontraste con su cita y qué no apareció en la biblioteca. Si armaste un documento, di cómo quedó y qué faltó.`;

/** Lo que se le pide al modelo local al final, después de lo que leyó. */
export const PEDIDO_CIERRE =
  "Ya no hay más consultas. Con lo que leíste arriba, responde ahora la pregunta en español, con citas. No escribas llamadas a herramientas.";

type Salida = Extract<Extract<ModelMessage, { role: "tool" }>["content"][number], { type: "tool-result" }>["output"];

function textoDeSalida(salida: Salida): string {
  switch (salida.type) {
    case "text":
    case "error-text":
      return salida.value;
    case "json":
    case "error-json":
      return JSON.stringify(salida.value);
    case "content":
      return salida.value.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
    default:
      return "(sin resultado)";
  }
}

/**
 * Pasa las consultas del turno a texto plano. Sin herramientas definidas,
 * llama.cpp no interpreta llamadas: si el historial trae las anteriores, Qwen
 * sigue "llamando" y escribe `<tool_call>` como si fuera la respuesta. Como
 * texto, el modelo ve lo que leyó y responde.
 */
export function consultasComoTexto(mensajes: ModelMessage[]): ModelMessage[] {
  const salida: ModelMessage[] = [];
  const agregar = (role: "user" | "assistant", text: string) => {
    if (!text.trim()) return;
    const anterior = salida.at(-1);
    // Mensajes seguidos del mismo rol se unen: algunas plantillas exigen alternar.
    if (anterior?.role === role && typeof anterior.content === "string") {
      anterior.content += `\n\n${text}`;
    } else {
      salida.push({ role, content: text });
    }
  };

  for (const m of mensajes) {
    if (m.role === "assistant" && typeof m.content !== "string") {
      const consultas = m.content.flatMap((p) =>
        p.type === "tool-call" ? [`Consulto ${p.toolName} con ${JSON.stringify(p.input)}.`] : [],
      );
      const texto = m.content.flatMap((p) => (p.type === "text" ? [p.text] : []));
      agregar("assistant", [...texto, ...consultas].join("\n"));
    } else if (m.role === "tool") {
      const resultados = m.content.flatMap((p) =>
        p.type === "tool-result" ? [`Resultado de ${p.toolName}:\n${textoDeSalida(p.output)}`] : [],
      );
      agregar("user", resultados.join("\n\n"));
    } else {
      salida.push(m);
    }
  }
  agregar("user", PEDIDO_CIERRE);
  return salida;
}

/**
 * Ajustes del último paso. El worker local (llama.cpp) ignora
 * `toolChoice: "none"`, así que ahí se quitan las herramientas y las
 * consultas previas van como texto. Con Claude se dejan definidas: Anthropic
 * rechaza un historial con llamadas a herramientas si no van en la petición.
 */
export function pasoFinal(instrucciones: string, mensajes: ModelMessage[]) {
  return {
    instructions: instrucciones + CIERRE,
    toolChoice: "none" as const,
    ...(env.IA_PROVEEDOR === "local" ? { activeTools: [], messages: consultasComoTexto(mensajes) } : {}),
  };
}
