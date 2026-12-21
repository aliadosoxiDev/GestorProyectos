import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { enlaceDocumento } from "@/features/conversaciones/documentos";
import { sinLlamadasEscritas } from "./pasos";

/** Texto de una respuesta del chat, con el enlace de los documentos que generó. Los tramos entre consultas van en párrafos aparte. */
export const textoDe = (m: UIMessage) =>
  m.parts
    .flatMap((p) => {
      if (isToolUIPart(p) && (getToolName(p) === "generarDocumento" || getToolName(p) === "editarDocumento") && p.state === "output-available") {
        const enlace = enlaceDocumento(p.output);
        return enlace ? [enlace] : [];
      }
      const texto = p.type === "text" ? sinLlamadasEscritas(p.text) : "";
      return texto ? [texto] : [];
    })
    .join("\n\n");
