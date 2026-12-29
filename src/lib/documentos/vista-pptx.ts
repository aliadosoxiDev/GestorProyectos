import "server-only";
import { cargarImagenDataUri, type PresupuestoImagenes } from "./ooxml";
import { leerPresentacion, type BloqueDiapositiva } from "./pptx";
import { escaparXml } from "./xml";

const conSaltos = (texto: string) => escaparXml(texto).replace(/\n/g, "<br>");

/**
 * El contenido de una presentación en HTML, una tarjeta por diapositiva, con
 * sus textos, tablas e imágenes en orden. No reproduce el diseño: para eso se
 * descarga el archivo.
 */
export async function cuerpoHtmlPresentacion(contenido: Uint8Array): Promise<string> {
  const { zip, diapositivas } = await leerPresentacion(contenido);
  const presupuesto: PresupuestoImagenes = {
    maxImagenes: 80,
    maxBytesPorImagen: 8 * 1024 * 1024,
    maxBytesTotales: 24 * 1024 * 1024,
    usadas: 0,
    bytesUsados: 0,
    cache: new Map(),
  };

  const bloqueHtml = async (b: BloqueDiapositiva): Promise<string> => {
    switch (b.tipo) {
      case "titulo":
        return `<h2>${conSaltos(b.texto)}</h2>`;
      case "texto":
        return `<p>${conSaltos(b.texto)}</p>`;
      case "tabla":
        return `<table>${b.filas.map((f) => `<tr>${f.map((c) => `<td>${escaparXml(c)}</td>`).join("")}</tr>`).join("")}</table>`;
      case "grafico":
        return `<p><strong>${escaparXml(b.titulo || "Gráfico")}</strong><br>${b.lineas.map(escaparXml).join("<br>")}</p>`;
      case "imagen": {
        const uri = await cargarImagenDataUri(zip, b.ruta, presupuesto);
        return uri ? `<p><img alt="${escaparXml(b.descripcion)}" src="${uri}"></p>` : "<p><em>Esta imagen no se puede mostrar aquí.</em></p>";
      }
    }
  };

  const tarjetas: string[] = [];
  for (const d of diapositivas) {
    const partes: string[] = [];
    for (const b of d.bloques) partes.push(await bloqueHtml(b));
    if (d.notas) partes.push(`<p><strong>Notas del orador</strong><br>${conSaltos(d.notas)}</p>`);
    tarjetas.push(
      `<section style="border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;margin:0 0 16px">` +
        `<p style="color:#64748b;font-size:12px">Diapositiva ${d.numero}${d.oculta ? ", oculta" : ""}</p>${partes.join("")}</section>`,
    );
  }
  return tarjetas.join("");
}
