import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { compilarPdfConAvisos, DocumentoNoCompilaError } from "@/lib/documentos/compilador-latex";
import { solapesPdf } from "@/lib/documentos/solapes-pdf";
import { paginasPdf } from "@/lib/documentos/texto-pdf";
import type { ArchivoHugo } from "../documentos";
import { pasajesInternos } from "../domain/uso-externo";
import type { RecursosDocumento } from "./docx-hugo";
import { comandosFiguras, figurasEntrada, problemaFiguras } from "./figuras-latex";
import { archivosLatex, plantillaLatex } from "./plantilla-latex";

/** Intentos fallidos por turno: después de estos, Hugo entrega con generarDocumento. */
export const MAX_INTENTOS_LATEX = 3;

/** Cuántas veces se le pide corregir la presentación de un PDF que ya salió. */
const MAX_RETOQUES = 2;

/** Una última página con menos texto que esto, contando membrete y pie, es un sobrante de la anterior. */
const MIN_ULTIMA_PAGINA = 500;

/** Lo que espera Hugo una compilación. El turno entero no puede pasar de cinco minutos. */
const ESPERA_MS = 100_000;

/** Con este nombre edita Hugo lo último que escribió en el turno y no salió. */
export const BORRADOR = "borrador";

/** Cuándo usa Hugo `generarLatex`. Va solo en los hilos de un proyecto. */
export const REGLA_LATEX = `LaTeX propio. generarDocumento es la primera opción: sale también en Word y se edita por secciones. Usa generarLatex cuando el diseño que piden no cabe en secciones con una tabla y una imagen: cronograma en barras (Gantt), organigrama, diagrama de flujo, línea de tiempo, plegable a columnas, matriz con celdas combinadas o con más de 8 columnas, fórmulas, o copiar la forma de un formato. Solo sale en PDF: si necesitan editarlo en Word, usa generarDocumento y dilo. Le aplican las mismas reglas de los demás documentos: a quién va, qué no se afirma sin soporte, los [corchetes] para lo que falta y los certificados con paquete, que no haces tú.
- Escribes el cuerpo, sin \\documentclass ni \\begin{document}. La aplicación pone la página carta, la letra Lato, el membrete con los logos y el pie. El título del documento sí lo escribes tú.
- Ya están cargados: graphicx, xcolor con table, enumitem, array, xltabular, booktabs, multirow, makecell, multicol, amsmath, pdflscape, tcolorbox, tikz (con positioning, arrows.meta, shapes.geometric, calc y fit), forest y pgfgantt. No los repitas en el preámbulo. No hay internet ni otras fuentes. Los colores hugonoche, hugogris, hugolinea, hugotabla y hugonota son los de los demás documentos.
- Escapa en el texto & % $ # _ y no uses emojis. En una tabla, las columnas de texto van con ancho (p{} o X) y las tablas largas en xltabular. Un diagrama ancho va en \\resizebox{\\linewidth}{!}{...}. No escribas rayas en el texto, tampoco como -- o ---.
- Tres figuras las dibuja la aplicación con los datos que pases en la llamada: "cronograma", "organigrama" y "riesgos". Pon los datos ahí y en el cuerpo solo la orden que dice dónde va: \\cronograma, \\organigrama o \\matrizriesgos, sola y sin argumentos. No las dibujes con tabla, TikZ ni ganttchart. En la lista de riesgos, cada fila lleva \\valoracion{R1} en la celda del nivel. La escala es la del contingente, de 1 a 3: producto 1 y 2 bajo, 3 y 4 medio, 6 y 9 alto. Para corregir una figura, manda sus datos completos en editarLatex.
- Otro diagrama va en TikZ: nodos con text width separados al menos 1.5cm, flechas en hugogris y rótulos cortos con fill=white.
- Una nota corta al final no puede irse sola a otra página: quita texto o achica el diagrama.
- Si no compila, recibes los errores con archivo y línea: corrige solo eso con editarLatex sobre "${BORRADOR}", sin volver a escribir todo. Si sale con avisos (algo fuera del margen, textos montados, una página casi vacía), corrígelos en el mismo turno. No ves la página: no digas que revisaste cómo quedó.`;

const diseno = {
  para: z.enum(["externo", "interno"]).optional().describe("externo si lo puede ver alguien fuera del equipo. interno solo si el equipo lo dijo."),
  orientacion: z.enum(["vertical", "horizontal"]).optional().describe("Horizontal para cronogramas y matrices anchas."),
  conMembrete: z.boolean().optional().describe("false para una pieza sin membrete, como un plegable. Con membrete si no se indica."),
  entidad: z.string().trim().max(120).optional().describe('Nombre a la derecha del membrete. "ALIADOS OXI" si no se indica.'),
  logos: z.array(z.string().trim().min(1).max(250)).max(3).optional().describe("Logos del expediente para el membrete. Sin este campo van los que se llaman Logo."),
  imagenes: z
    .array(z.string().trim().min(1).max(250))
    .max(8)
    .optional()
    .describe("Imágenes del expediente o gráficas .png de ejecutarCodigo. En el cuerpo se llaman imagen1, imagen2, en este orden: \\includegraphics[width=0.8\\linewidth]{imagen1}."),
  ...figurasEntrada,
};

export const latexGuardado = z.object({
  titulo: z.string().trim().min(1).max(250).describe("Nombra el archivo y va en el pie de página."),
  ...diseno,
  preambulo: z.string().max(8_000).default("").describe("Opcional: comandos y estilos propios. Sin \\documentclass."),
  cuerpo: z.string().trim().min(40).max(40_000).describe("El LaTeX que va dentro del documento."),
});
export type LatexGuardado = z.infer<typeof latexGuardado>;

const cambioTexto = z.object({
  buscar: z.string().min(1).describe("Trozo exacto del preámbulo o del cuerpo, con lo necesario alrededor para que aparezca una sola vez."),
  reemplazar: z.string().describe("Lo que queda en su lugar. Vacío para borrarlo."),
});

const edicion = z.object({
  archivo: z.string().trim().min(1).describe(`El archivo como aparece en su enlace de descarga, o "${BORRADOR}" para lo último que escribiste en este turno.`),
  cambios: z.array(cambioTexto).max(40).default([]).describe("Se aplican en orden."),
  titulo: latexGuardado.shape.titulo.optional(),
  ...diseno,
});

const sinDuplicar = (tex: string) => tex.replaceAll("\\\\", "\\");

/**
 * Deshace las barras duplicadas: los modelos escapan de más y mandan
 * `\\section` por `\section`. Solo si todas vienen en pares y alguna abre un
 * comando: en un LaTeX bien escrito siempre hay barras sueltas.
 */
export function corregirBarras(tex: string): string {
  const todasDobles = (tex.match(/\\+/g) ?? []).every((barras) => barras.length % 2 === 0);
  return todasDobles && /\\\\(?:[a-z]+\*?[{[]|cronograma|organigrama|matrizriesgos)/.test(tex) ? sinDuplicar(tex) : tex;
}

/** Aplica buscar y reemplazar sobre la fuente. Un trozo que no está, o que está dos veces, no cambia nada. */
export function editarFuenteLatex(fuente: LatexGuardado, cambios: readonly z.infer<typeof cambioTexto>[]): LatexGuardado | { error: string } {
  const partes = { preambulo: fuente.preambulo, cuerpo: fuente.cuerpo };
  for (const cambio of cambios) {
    // El trozo que solo aparece sin las barras duplicadas trae duplicado también su reemplazo.
    const duplicado = !`${partes.preambulo}\0${partes.cuerpo}`.includes(cambio.buscar);
    const [buscar, reemplazar] = duplicado ? [sinDuplicar(cambio.buscar), sinDuplicar(cambio.reemplazar)] : [cambio.buscar, cambio.reemplazar];
    const veces = { preambulo: partes.preambulo.split(buscar).length - 1, cuerpo: partes.cuerpo.split(buscar).length - 1 };
    const total = veces.preambulo + veces.cuerpo;
    if (total !== 1) {
      const trozo = `«${buscar.slice(0, 120)}»`;
      return { error: total === 0 ? `No está ${trozo}. Lee la fuente con leerDocumentoGenerado (también sirve para el borrador) y copia el trozo exacto.` : `${trozo} aparece ${total} veces. Agrega texto alrededor para que sea único.` };
    }
    const donde = veces.cuerpo ? "cuerpo" : "preambulo";
    partes[donde] = partes[donde].split(buscar).join(reemplazar);
  }
  return { ...fuente, ...partes };
}

const PAQUETES = String.raw`\usepackage{booktabs}
\usepackage{multirow}
\usepackage{makecell}
\usepackage{multicol}
\usepackage{amsmath}
\usepackage{pdflscape}
\usepackage[most]{tcolorbox}
\usepackage{tikz}
\usetikzlibrary{positioning,arrows.meta,shapes.geometric,calc,fit}
\usepackage{pgfgantt}
\usepackage{forest}
`;

/** El documento como lo entienden la plantilla y la búsqueda de imágenes: una sección por imagen, en su orden. */
const comoDocumento = (f: LatexGuardado) => ({
  titulo: f.titulo,
  orientacion: f.orientacion,
  membrete: { entidad: f.entidad, logos: f.logos },
  secciones: [...new Set(f.imagenes)].map((nombre) => ({ encabezado: "", texto: "", imagen: { nombre } })),
});
export type DocumentoLatex = ReturnType<typeof comoDocumento>;

/** Los archivos de la compilación. El cuerpo va aparte para que las líneas de los errores sean las que escribió Hugo. */
export function archivosDeFuente(fuente: LatexGuardado, doc: DocumentoLatex, recursos: RecursosDocumento): Record<string, string> {
  const archivos: Record<string, string> = {
    "documento.tex": plantillaLatex({ doc, recursos, cuerpo: "\\input{cuerpo}", preambulo: `${PAQUETES}${comandosFiguras(fuente)}\\input{preambulo}\n`, conMembrete: fuente.conMembrete !== false }),
    "preambulo.tex": `${fuente.preambulo}\n`,
    "cuerpo.tex": `${fuente.cuerpo}\n`,
  };
  const { logos, imagenes } = archivosLatex(doc, recursos);
  if (fuente.conMembrete !== false) for (const l of logos) archivos[l.archivo] = Buffer.from(l.logo.bytes).toString("base64");
  for (const [clave, archivo] of imagenes) archivos[archivo] = Buffer.from(recursos.imagenes.get(clave)!.bytes).toString("base64");
  return archivos;
}

/** Lo que dice el PDF ya armado. Se revisa ahí y no en la fuente: en TikZ `--` es una línea, y un comando puede armar cualquier texto. */
export function revisarTexto(paginas: readonly string[], para: LatexGuardado["para"]): { interno: string | null; rayas: string[] } {
  const textos = paginas.map((p) => p.replace(/\s+/g, " "));
  const internos = para === "interno" ? [] : pasajesInternos(textos);
  return {
    interno: internos.length ? internos.slice(0, 5).map((i) => `${i.que} («${i.pasaje}»)`).join(", ") : null,
    rayas: textos.flatMap((t) => [...t.matchAll(/.{0,30}[–—].{0,30}/g)].map((m) => m[0].trim())).slice(0, 5),
  };
}

type Salida = { archivos: ArchivoHugo[]; paginas?: number; avisos?: string[]; error?: string; errores?: string[]; siguiente?: string };

/** Las dos herramientas con que Hugo escribe su propio LaTeX. Entregar, leer la fuente y buscar imágenes los pone el turno. */
export function herramientasLatex({
  resolver,
  entregar,
  leer,
}: {
  /** Completa los nombres de las gráficas del turno y trae los logos y las imágenes. */
  resolver: (doc: DocumentoLatex) => Promise<{ doc: DocumentoLatex; recursos: RecursosDocumento } | { error: string }>;
  /** Guarda el PDF con su fuente y lo suma a las descargas del turno. */
  entregar: (fuente: LatexGuardado, bytes: Uint8Array) => Promise<ArchivoHugo>;
  leer: (archivo: string) => Promise<LatexGuardado | { error: string }>;
}) {
  let borrador: LatexGuardado | null = null;
  let fallidos = 0;
  let conAvisos = 0;

  const fallo = (salida: Omit<Salida, "archivos">): Salida => {
    fallidos++;
    return {
      archivos: [],
      ...salida,
      siguiente:
        fallidos >= MAX_INTENTOS_LATEX
          ? "No lo intentes más en este turno. Entrega el contenido con generarDocumento y dile al equipo qué parte del diseño no salió."
          : `Corrígelo con editarLatex sobre "${BORRADOR}": solo lo que falló.`,
    };
  };

  async function armar(escrita: LatexGuardado, abortSignal?: AbortSignal): Promise<Salida> {
    const fuente = { ...escrita, preambulo: corregirBarras(escrita.preambulo), cuerpo: corregirBarras(escrita.cuerpo) };
    if (fallidos >= MAX_INTENTOS_LATEX) return { archivos: [], error: "Ya se agotaron los intentos de este turno. Usa generarDocumento." };
    borrador = fuente;
    if (/\\documentclass|\\(?:begin|end)\s*\{document\}/.test(fuente.preambulo + fuente.cuerpo)) {
      return fallo({ error: "Sobra \\documentclass, \\begin{document} o \\end{document}: los pone la aplicación." });
    }
    const problema = problemaFiguras(fuente);
    if (problema) return fallo({ error: problema });
    const listo = await resolver(comoDocumento(fuente));
    if ("error" in listo) return fallo({ error: listo.error });
    // Con el nombre completo de cada gráfica, el documento se puede editar otro día.
    const completa: LatexGuardado = { ...fuente, ...(fuente.imagenes && { imagenes: listo.doc.secciones.map((s) => s.imagen.nombre) }) };
    borrador = completa;

    const limite = AbortSignal.timeout(ESPERA_MS);
    try {
      const { bytes, avisos } = await compilarPdfConAvisos(
        archivosDeFuente(completa, listo.doc, listo.recursos),
        abortSignal ? AbortSignal.any([abortSignal, limite]) : limite,
      );
      const paginas = await paginasPdf(bytes);
      const { interno, rayas } = revisarTexto(paginas, completa.para);
      if (interno) {
        return fallo({ error: `No se entregó: lo puede ver alguien de afuera y ${interno}. Quita o reescribe esos pasajes. Si el equipo debe saberlo, dilo en tu respuesta.` });
      }
      const archivo = await entregar(completa, bytes);
      const solapes = await solapesPdf(bytes);
      const sobrante = paginas.length > 1 && paginas.at(-1)!.replace(/\s+/g, " ").length < MIN_ULTIMA_PAGINA;
      const problemas = [
        ...avisos,
        ...solapes.map(({ pagina, textos: [a, b] }) => `Página ${pagina}: «${a}» y «${b}» quedaron montados uno sobre otro`),
        ...(sobrante ? [`La página ${paginas.length} quedó casi vacía: haz que su contenido quepa en la anterior`] : []),
        ...rayas.map((r) => `Hay una raya en «${r}»: cámbiala por punto o coma`),
      ];
      if (problemas.length) conAvisos++;
      return {
        archivos: [archivo],
        paginas: paginas.length,
        ...(problemas.length > 0 && { avisos: problemas, siguiente:
            conAvisos <= MAX_RETOQUES
              ? `El PDF ya quedó como descarga. Corrige los avisos con editarLatex sobre "${BORRADOR}" sin cambiar el título: la versión nueva reemplaza a esta.`
              : "El PDF ya quedó como descarga. No lo cambies más en este turno y dile al equipo qué debe revisar en la página.",
        }),
      };
    } catch (error) {
      if (abortSignal?.aborted) throw error;
      if (error instanceof DocumentoNoCompilaError) {
        const errores = error.errores.slice(0, 8).map((e) => {
        const texto = e.archivo === "cuerpo.tex" ? completa.cuerpo : e.archivo === "preambulo.tex" ? completa.preambulo : "";
        const renglon = e.linea ? texto.split("\n")[e.linea - 1]?.trim().slice(0, 200) : "";
        return `${e.archivo ?? "sin archivo"}${e.linea ? `, línea ${e.linea}` : ""}: ${e.mensaje}${renglon ? ` En: ${renglon}` : ""}`;
      });
        return fallo({ error: "El LaTeX no compiló.", errores });
      }
      console.error("Falló el PDF de generarLatex", error);
      // No es culpa del LaTeX: insistir gasta el turno esperando al mismo servicio.
      fallidos = MAX_INTENTOS_LATEX;
      return { archivos: [], error: "El compilador no respondió. Entrega el contenido con generarDocumento, que deja al menos el Word, y dilo." };
    }
  }

  const generarLatex = tool({
    description:
      "Crea un PDF con LaTeX escrito por ti, para diseños que no caben en generarDocumento: cronograma Gantt, organigrama, diagrama, plegable, matriz con celdas combinadas, fórmulas o la forma de un formato. No sale en Word.",
    inputSchema: latexGuardado,
    execute: (fuente, { abortSignal }) => armar(fuente, abortSignal),
  });

  const editarLatex = tool({
    description: "Cambia un PDF hecho con generarLatex, o corrige el que no compiló, buscando y reemplazando trozos exactos de su fuente. Sale un archivo nuevo.",
    inputSchema: edicion,
    execute: async ({ archivo, cambios, ...otros }, { abortSignal }): Promise<Salida> => {
      const fuente = archivo === BORRADOR ? (borrador ?? { error: "En este turno no has escrito LaTeX. Usa el nombre del archivo o generarLatex." }) : await leer(archivo);
      if ("error" in fuente) return { archivos: [], error: fuente.error };
      const editada = editarFuenteLatex(fuente, cambios);
      if ("error" in editada) return { archivos: [], error: editada.error };
      const definidos = Object.fromEntries(Object.entries(otros).filter(([, v]) => v !== undefined));
      const revisada = latexGuardado.safeParse({ ...editada, ...definidos });
      return revisada.success ? armar(revisada.data, abortSignal) : { archivos: [], error: "El documento quedaría vacío o demasiado largo." };
    },
  });

  return { herramientas: { generarLatex, editarLatex }, leerBorrador: () => borrador };
}
