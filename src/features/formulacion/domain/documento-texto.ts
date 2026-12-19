import type { ArbolDocumento, BloqueDocumento, DocumentoTecnico } from "@/db/schema";
import { CAPITULOS } from "./capitulos";

/**
 * El documento técnico en texto plano con marcas de Markdown, para que el
 * validador lo lea como lo leería una persona. Cada capítulo lleva su id para
 * que las observaciones lo nombren.
 */

const arbolEnTexto = (titulo: string, a: ArbolDocumento, arriba: string, abajo: string) =>
  [
    `[${titulo}] Centro: ${a.centro}`,
    ...a.efectos.map((r) => `  ${arriba}: ${r.texto}${r.hijos.length ? ` (indirectos: ${r.hijos.join(". ")})` : ""}`),
    ...a.causas.map((r) => `  ${abajo}: ${r.texto}${r.hijos.length ? ` (indirectos: ${r.hijos.join(". ")})` : ""}`),
  ].join("\n");

export function bloqueEnTexto(b: BloqueDocumento): string {
  switch (b.tipo) {
    case "parrafo":
      return b.texto;
    case "lista":
      return b.items.map((i) => `- ${i}`).join("\n");
    case "tabla":
      return [
        `Tabla: ${b.titulo}`,
        `| ${b.columnas.join(" | ")} |`,
        ...b.filas.map((f) => `| ${f.join(" | ")} |`),
        `Fuente: ${b.fuente}`,
      ].join("\n");
    case "arbol":
      return `[Aquí va el árbol de ${b.cual}]`;
    case "vista":
      return `[Aquí va la tabla de ${b.cual} que arma el código con los datos del proyecto]`;
  }
}

export function documentoEnTexto(d: DocumentoTecnico): string {
  const porId = new Map(d.capitulos.map((c) => [c.id, c]));
  const partes = [`Nombre corto: ${d.nombreCorto}`, `Duración: ${d.duracionMeses ? `${d.duracionMeses} meses` : "sin definir"}`];
  // Los árboles van al principio: el documento los muestra en su capítulo aunque el bloque falte.
  if (d.arbolProblemas) partes.push(arbolEnTexto("Árbol de problemas", d.arbolProblemas, "Efecto", "Causa"));
  if (d.arbolObjetivos) partes.push(arbolEnTexto("Árbol de objetivos", d.arbolObjetivos, "Fin", "Medio"));
  for (const c of CAPITULOS) {
    partes.push(`# ${c.titulo} (capítulo: ${c.id})`);
    const contenido = porId.get(c.id);
    if (!contenido) {
      partes.push("[Capítulo sin redactar]");
      continue;
    }
    partes.push(...contenido.bloques.map((b) => bloqueEnTexto(b)));
    for (const a of contenido.apartados) {
      partes.push(`${"#".repeat(a.nivel)} ${a.titulo}`, ...a.bloques.map((b) => bloqueEnTexto(b)));
    }
  }
  if (d.vacios.length > 0) partes.push("# Datos que el formulador declaró por confirmar", ...d.vacios.map((v) => `- ${v}`));
  return partes.join("\n\n");
}
