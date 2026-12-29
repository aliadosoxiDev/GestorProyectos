import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_IMAGENES_TRANSCRITAS, textoDePresentacion } from "./pptx";
import { cuerpoHtmlPresentacion } from "./vista-pptx";

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rels = (lista: [id: string, tipo: string, destino: string][]) =>
  `<Relationships>${lista.map(([id, tipo, destino]) => `<Relationship Id="${id}" Type="${REL}/${tipo}" Target="${destino}"/>`).join("")}</Relationships>`;
const parrafos = (...textos: string[]) => `<p:txBody>${textos.map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join("")}</p:txBody>`;
const forma = (texto: string, marcador = "") =>
  `<p:sp><p:nvSpPr><p:nvPr>${marcador ? `<p:ph type="${marcador}"/>` : ""}</p:nvPr></p:nvSpPr>${parrafos(texto)}</p:sp>`;
const foto = (id: string, descripcion = "") =>
  `<p:pic><p:nvPicPr><p:cNvPr id="9" descr="${descripcion}"/></p:nvPicPr><p:blipFill><a:blip r:embed="${id}"/></p:blipFill></p:pic>`;
const diapositiva = (cuerpo: string, atributos = "") => `<p:sld ${atributos}><p:cSld><p:spTree>${cuerpo}</p:spTree></p:cSld></p:sld>`;

/** Un PNG del que solo importan la firma y las medidas. */
function png(ancho: number, alto: number) {
  const b = Buffer.alloc(32);
  b.write("\x89PNG\r\n\x1a\n", "latin1");
  b.writeUInt32BE(ancho, 16);
  b.writeUInt32BE(alto, 20);
  return new Uint8Array(b);
}

async function pptx(diapositivas: string[], partes: Record<string, string | Uint8Array> = {}) {
  const zip = new JSZip();
  // Los archivos van al revés que el orden de proyección, que es el que manda.
  const archivo = (i: number) => `slides/slide${diapositivas.length - i}.xml`;
  zip.file("ppt/presentation.xml", `<p:presentation><p:sldIdLst>${diapositivas.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join("")}</p:sldIdLst></p:presentation>`);
  zip.file("ppt/_rels/presentation.xml.rels", rels(diapositivas.map((_, i) => [`rId${i + 1}`, "slide", archivo(i)])));
  diapositivas.forEach((xml, i) => zip.file(`ppt/${archivo(i)}`, xml));
  for (const [ruta, contenido] of Object.entries(partes)) zip.file(ruta, contenido);
  return zip.generateAsync({ type: "uint8array" });
}

afterEach(() => vi.restoreAllMocks());

describe("textoDePresentacion", () => {
  it("lee títulos, textos agrupados y tablas en el orden en que se proyectan", async () => {
    const tabla = `<p:graphicFrame><a:graphic><a:tbl><a:tr><a:tc>${parrafos("Sede")}</a:tc><a:tc>${parrafos("Área")}</a:tc></a:tr><a:tr><a:tc>${parrafos("CDITI")}</a:tc><a:tc>${parrafos("120 m²")}</a:tc></a:tr></a:tbl></a:graphic></p:graphicFrame>`;
    const archivo = await pptx([
      diapositiva(forma("Afectaciones &amp; daños", "title") + `<p:grpSp>${forma("Muro norte")}</p:grpSp>` + forma("1", "sldNum")),
      diapositiva(tabla, 'show="0"'),
    ]);
    expect(await textoDePresentacion(archivo, null)).toEqual({
      paginas: 2,
      texto: "[Página 1]\n# Afectaciones & daños\n\nMuro norte\n\n[Página 2]\n[Diapositiva oculta]\n| Sede | Área |\n| CDITI | 120 m² |",
    });
  });

  it("lee los valores de un gráfico, un diagrama y las notas", async () => {
    const marco = (dentro: string) => `<p:graphicFrame><a:graphic><a:graphicData>${dentro}</a:graphicData></a:graphic></p:graphicFrame>`;
    const archivo = await pptx([diapositiva(marco('<c:chart r:id="rId1"/>') + marco('<dgm:relIds r:dm="rId2" r:lo="rId9"/>'))], {
      "ppt/slides/_rels/slide1.xml.rels": rels([["rId1", "chart", "../charts/chart1.xml"], ["rId2", "diagramData", "../diagrams/data1.xml"], ["rId3", "notesSlide", "../notesSlides/notesSlide1.xml"]]),
      "ppt/charts/chart1.xml":
        "<c:chartSpace><c:chart><c:title><a:t>Daños</a:t></c:title><c:ser><c:tx><c:v>Sedes</c:v></c:tx>" +
        '<c:cat><c:pt idx="0"><c:v>Grave</c:v></c:pt><c:pt idx="1"><c:v>Leve</c:v></c:pt></c:cat><c:val><c:pt idx="0"><c:v>3</c:v></c:pt><c:pt idx="1"><c:v>7</c:v></c:pt></c:val></c:ser></c:chart></c:chartSpace>',
      "ppt/diagrams/data1.xml": "<dgm:dataModel><dgm:pt><dgm:t><a:p><a:r><a:t>Visita</a:t></a:r></a:p></dgm:t></dgm:pt></dgm:dataModel>",
      "ppt/notesSlides/notesSlide1.xml": `<p:notes><p:cSld><p:spTree>${forma("Confirmar con la alcaldía", "body")}</p:spTree></p:cSld></p:notes>`,
    });
    const { texto } = await textoDePresentacion(archivo, null);
    expect(texto).toBe("[Página 1]\n[Gráfico: Daños]\nSedes: Grave = 3, Leve = 7\n\n- Visita\n\n[Notas del orador]\nConfirmar con la alcaldía");
  });

  it("transcribe cada imagen una vez, sin los íconos", async () => {
    const relaciones = rels([["rId1", "image", "../media/info.png"], ["rId2", "image", "../media/icono.png"]]);
    const archivo = await pptx([diapositiva(foto("rId1", "Mapa de daños") + foto("rId2")), diapositiva(foto("rId1"))], {
      "ppt/slides/_rels/slide1.xml.rels": relaciones,
      "ppt/slides/_rels/slide2.xml.rels": relaciones,
      "ppt/media/info.png": png(1600, 900),
      "ppt/media/icono.png": png(32, 32),
    });
    const transcribir = vi.fn(async () => "12 aulas afectadas");
    const { texto } = await textoDePresentacion(archivo, transcribir);
    expect(transcribir).toHaveBeenCalledExactlyOnceWith(expect.any(Uint8Array), "image/png");
    expect(texto).toBe("[Página 1]\n[Imagen transcrita]\n12 aulas afectadas\n[Texto alternativo: Mapa de daños]\n\n[Página 2]");
  });

  it("avisa la imagen que no pudo leer, y queda sin texto si no hay nada más", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const partes = { "ppt/slides/_rels/slide1.xml.rels": rels([["rId1", "image", "../media/info.png"]]), "ppt/media/info.png": png(1600, 900) };
    const falla = async () => { throw new Error("HTTP 529"); };
    expect(await textoDePresentacion(await pptx([diapositiva(foto("rId1"))], partes), falla)).toEqual({ paginas: 1, texto: null });
    const { texto } = await textoDePresentacion(await pptx([diapositiva(forma("Sede") + foto("rId1"))], partes), falla);
    expect(texto).toContain("[Imagen que no se pudo leer: falló la transcripción]");
  });

  it("no transcribe más imágenes que el tope y lo dice", async () => {
    const n = MAX_IMAGENES_TRANSCRITAS + 5;
    const ids = Array.from({ length: n }, (_, i) => i);
    const archivo = await pptx([diapositiva(ids.map((i) => foto(`r${i}`)).join(""))], {
      "ppt/slides/_rels/slide1.xml.rels": rels(ids.map((i) => [`r${i}`, "image", `../media/${i}.png`])),
      ...Object.fromEntries(ids.map((i) => [`ppt/media/${i}.png`, png(500, 500)])),
    });
    const transcribir = vi.fn(async () => "Foto");
    const { texto } = await textoDePresentacion(archivo, transcribir);
    expect(transcribir).toHaveBeenCalledTimes(MAX_IMAGENES_TRANSCRITAS);
    expect(texto).toContain("[Imagen sin leer: la presentación trae demasiadas");
  });

  it("lanza si el archivo no es una presentación", async () => {
    await expect(textoDePresentacion(await new JSZip().file("a.txt", "a").generateAsync({ type: "uint8array" }), null)).rejects.toThrow();
  });
});

describe("cuerpoHtmlPresentacion", () => {
  it("muestra textos e imágenes y escapa el contenido", async () => {
    const archivo = await pptx([diapositiva(forma("&lt;script&gt;") + foto("rId1"))], {
      "ppt/slides/_rels/slide1.xml.rels": rels([["rId1", "image", "../media/info.png"]]),
      "ppt/media/info.png": png(1600, 900),
    });
    const html = await cuerpoHtmlPresentacion(archivo);
    expect(html).toContain("Diapositiva 1");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('src="data:image/png;base64,');
  });
});
