import { describe, expect, it } from "vitest";
import { leerLogosInstitucionales } from "@/lib/documentos/logo-aliados";
import { cuerpoMiniaturaDocx, paginaHtmlDocx } from "@/lib/documentos/vista-docx";
import { docxHugo } from "./docx-hugo";

describe("vista-docx con documentos de Hugo", () => {
  it("reproduce el membrete con logos, recuadro amarillo, ficha, secciones, firmas sin bordes y paginación", async () => {
    const logos = await leerLogosInstitucionales();
    const filasLargas = Array.from({ length: 34 }, (_, i) => [
      `Ítem ${i + 1}`,
      "Suministro e instalación de equipos de conectividad escolar y puntos de acceso inalámbrico en sede educativa rural",
      `$${(i + 1) * 15}.000.000`,
    ]);
    filasLargas.push(["Total", "Inversión directa estimada", "$9.945.000.000"]);

    const bytes = await docxHugo(
      {
        titulo: "Ficha técnica del proyecto",
        subtitulo: "Conectividad escolar, terminales de acceso y formación docente, Risaralda",
        nota: "Presupuesto estimado de $18.000 millones en proceso de aterrizaje con estudios de mercado.",
        membrete: {
          entidad: "UNIÓN TEMPORAL ALIADOS OXI, SMP PRORISARALDA",
          lema: "Obras por Impuestos para la Reconstrucción",
        },
        piePagina: "Ficha técnica, ID MGA 1897046",
        ficha: [
          { dato: "Proyecto", detalle: "Dotación para el fortalecimiento de la calidad educativa" },
          { dato: "Modalidad", detalle: "Obras por Impuestos para la Reconstrucción (OXI-R), opción Fiducia" },
          { dato: "Responsable", detalle: "[Pendiente confirmar interventoría]" },
        ],
        secciones: [
          {
            encabezado: "1. Alcance técnico",
            texto: "El proyecto interviene **306 sedes educativas** oficiales en 12 municipios no certificados.",
            vinetas: ["Conectividad satelital y fibra óptica", "Formación docente en apropiación digital"],
            tabla: {
              columnas: ["Rubro", "Descripción", "Valor"],
              filas: filasLargas,
            },
          },
        ],
        firmas: [
          { nombre: "María Fernanda Gómez", cargo: "Representante legal", entidad: "Aliados Oxi" },
          { nombre: "Carlos Alberto Ríos", cargo: "Secretario de Educación", entidad: "Gobernación de Risaralda" },
        ],
      },
      { logos, imagenes: new Map() },
    );

    const html = await paginaHtmlDocx(bytes, { titulo: "ficha-tecnica-del-proyecto.docx" });

    // Logos institucionales incrustados y fuente Arial definida en styles.xml.
    expect(html).toContain("data:image/png;base64,");
    expect(html).toContain("Arial, 'Helvetica Neue'");
    expect(html).toContain("UNIÓN TEMPORAL ALIADOS OXI, SMP PRORISARALDA");
    expect(html).toContain("Obras por Impuestos para la Reconstrucción");

    // Recuadro amarillo de nota para revisión y colores institucionales.
    expect(html).toContain("background-color:#FFF2CC");
    expect(html).toContain("Nota para revisión.");
    expect(html).toContain("color:#072A40");
    expect(html).toContain("background-color:#E5E7EB");
    expect(html).toContain("text-align:center");

    // Marcador entre corchetes resaltado en amarillo y viñetas con sangría colgante alineada.
    expect(html).toContain("[Pendiente confirmar interventoría]");
    expect(html).toContain("background-color:#FFF176");
    expect(html).toContain('class="docx-marcador"');

    // Paginación real en varias hojas con numeración resuelta en el pie y encabezado de tabla repetido.
    const hojas = [...html.matchAll(/data-pagina="(\d+)"/g)].map((m) => Number(m[1]));
    expect(hojas.length).toBeGreaterThanOrEqual(2);
    expect(hojas[0]).toBe(1);
    const total = hojas.length;
    expect(html).toContain("Ficha técnica, ID MGA 1897046");
    expect(html).toContain(">1<");
    expect(html).toContain(`>${total}<`);
    expect(html).not.toContain("\uE001");
    expect(html).not.toContain("\uE002");

    // La cabecera de la tabla larga (`Rubro`) se repite al continuar en la página siguiente.
    expect([...html.matchAll(/>Rubro</g)].length).toBeGreaterThanOrEqual(2);

    // La tabla de dos firmas conserva sus bordes desactivados.
    expect(html).toContain("María Fernanda Gómez");
    expect(html).toContain("border-top:none;border-right:none;border-bottom:none;border-left:none");

    // La miniatura dibuja únicamente la primera hoja escalada a 720 px con su membrete.
    const miniatura = await cuerpoMiniaturaDocx(bytes, { anchoPx: 720 });
    expect([...miniatura.matchAll(/data-pagina="/g)]).toHaveLength(1);
    expect(miniatura).toContain("calc(720px / 816)");
    expect(miniatura).toContain("UNIÓN TEMPORAL ALIADOS OXI, SMP PRORISARALDA");
  });
});
