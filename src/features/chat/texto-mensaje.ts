import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { archivosDeSalida, BORRADOR, descargasDelTurno, notaPropuesto } from "@/features/conversaciones/documentos";
import { sinLlamadasEscritas } from "./pasos";

const ENTREGAN_ARCHIVOS = new Set(["generarDocumento", "editarDocumento", "generarExcel", "generarLatex", "editarLatex"]);

/**
 * Texto de una respuesta del chat, con las descargas de los documentos que
 * generó al final. Si Hugo rehizo el mismo documento en el turno, deja solo la
 * última versión, también si al corregir un diseño le cambió el título, y quita los enlaces que haya escrito por su cuenta.
 */
export function textoDe(m: UIMessage): string {
  const descargas = descargasDelTurno();
  const textos: string[] = [];
  let ultimoLatex: string | undefined;
  /** Lo que Hugo puso por su criterio, del último documento del turno. */
  let propuesto: string[] = [];

  for (const p of m.parts) {
    if (isToolUIPart(p) && ENTREGAN_ARCHIVOS.has(getToolName(p)) && p.state === "output-available") {
      const archivos = archivosDeSalida(p.output);
      const herramienta = getToolName(p);
      if (archivos.length && (herramienta === "generarLatex" || herramienta === "editarLatex")) {
        const corrige = herramienta === "editarLatex" && (p.input as { archivo?: unknown } | undefined)?.archivo === BORRADOR;
        if (corrige && ultimoLatex) descargas.quitar(ultimoLatex);
        ultimoLatex = archivos[0].archivo;
      }
      descargas.agregar(archivos);
      if (archivos.length && (herramienta === "generarDocumento" || herramienta === "editarDocumento")) propuesto = (p.output as { propuesto?: string[] }).propuesto ?? [];
      continue;
    }
    if (p.type === "text") {
      const texto = sinLlamadasEscritas(p.text);
      if (texto) textos.push(texto);
    }
  }

  return descargas.junto([...textos, ...(propuesto.length ? [notaPropuesto(propuesto)] : [])]);
}
