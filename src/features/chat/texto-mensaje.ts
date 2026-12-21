import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { archivosDeSalida, descargasDelTurno } from "@/features/conversaciones/documentos";
import { sinLlamadasEscritas } from "./pasos";

/**
 * Texto de una respuesta del chat, con las descargas de los documentos que
 * generó al final. Si Hugo rehizo el mismo documento en el turno, deja solo la
 * última versión y quita los enlaces que haya escrito por su cuenta.
 */
export function textoDe(m: UIMessage): string {
  const descargas = descargasDelTurno();
  const textos: string[] = [];

  for (const p of m.parts) {
    if (isToolUIPart(p) && (getToolName(p) === "generarDocumento" || getToolName(p) === "editarDocumento") && p.state === "output-available") {
      descargas.agregar(archivosDeSalida(p.output));
      continue;
    }
    if (p.type === "text") {
      const texto = sinLlamadasEscritas(p.text);
      if (texto) textos.push(texto);
    }
  }

  return descargas.junto(textos);
}
