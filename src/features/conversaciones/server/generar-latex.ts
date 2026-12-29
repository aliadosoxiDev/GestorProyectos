import "server-only";
import { isDeepStrictEqual } from "node:util";
import { tool } from "ai";
import { z } from "zod";
import { compilarPdfConAvisos, DocumentoNoCompilaError } from "@/lib/documentos/compilador-latex";
import { solapesPdf } from "@/lib/documentos/solapes-pdf";
import { contarPaginasPdf, paginasPdf } from "@/lib/documentos/texto-pdf";
import { MUCHAS_SIN_TILDE, palabrasSinTilde } from "@/lib/tildes";
import type { ArchivoHugo } from "../documentos";
import { pasajesInternos } from "../domain/uso-externo";
import type { RecursosDocumento } from "./docx-hugo";
import { comandosFiguras, figurasEntrada, problemaFiguras } from "./figuras-latex";
import { archivosLatex, coloresLatex, plantillaLatex } from "./plantilla-latex";
import { MAX_PAGINAS_VISIBLES, mirarArchivo, revisarVisualmente, type ArchivoVisible, type RevisionVisual } from "./ver-documento";

/** Intentos fallidos seguidos: después de estos, Hugo entrega con generarDocumento. */
export const MAX_INTENTOS_LATEX = 5;

/** Cuántas veces se le pide corregir la presentación de un PDF que ya salió. */
export const MAX_RETOQUES = 4;

/** El turno entero no puede pasar de cinco minutos: desde aquí no se piden más retoques, y desde el segundo no se compila más. */
const HASTA_RETOCAR_MS = 170_000;
const HASTA_COMPILAR_MS = 230_000;

/** Una última página con menos texto que esto, contando membrete y pie, es un sobrante de la anterior. */
const MIN_ULTIMA_PAGINA = 500;

/** Lo que espera Hugo una compilación. */
const ESPERA_MS = 100_000;

/** Va con la fuente al leerla: DeepSeek vio ahí un color que no hacía efecto, creyó que ya estaba y entregó el mismo PDF. */
export const AVISO_FUENTE =
  `Esto es lo que se escribió, no cómo se ve. Si el equipo pide algo que ya parece estar aquí, es que no se ve: míralo con verDocumento, quita lo que no hizo efecto y cámbialo con editarLatex de otra forma.`;

/** Con este nombre edita Hugo lo último que escribió en el turno y no salió. */
export const BORRADOR = "borrador";

/** Cuándo usa Hugo `generarLatex`. Va solo en los hilos de un proyecto. */
export const REGLA_LATEX = `Diseño propio en LaTeX. generarDocumento sirve para cartas, informes, actas y fichas corrientes: sale también en Word y se edita por secciones. Usa generarLatex cuando el diseño no cabe ahí (cronograma en barras, organigrama, diagrama, línea de tiempo, plegable, afiche, portada, matriz con celdas combinadas, fórmulas) o cuando piden algo a su gusto: otra distribución, otra letra, otro membrete, copiar un formato. No contestes que un diseño no se puede: escríbelo. Solo sale en PDF: si necesitan editarlo en Word, usa generarDocumento y di qué parte del diseño se pierde. Le aplican las mismas reglas de los demás documentos: a quién va, qué no se afirma sin soporte, los [corchetes] para lo que falta y los certificados con paquete, que no haces tú.

Cuánto controlas, de menos a más:
1. Solo el cuerpo: la aplicación pone página carta, letra Lato, membrete con logos y pie. Lo normal si no piden otra cosa. El título lo escribes tú.
2. El cuerpo y el "preambulo", que va de último y manda sobre lo de la aplicación: \\geometry{...} para márgenes, \\setmainfont{...} para la letra, \\definecolor{hugonoche}{HTML}{...} para el color principal (negro: cámbialo solo si el equipo pide otro color), \\fancyhead y \\fancyfoot para el membrete y el pie, \\titleformat para los títulos. "conMembrete" en false lo quita.
3. El documento completo: el cuerpo empieza en \\documentclass y termina en \\end{document}. Todo es tuyo: tamaño de página, portada, fondos, columnas, encabezados. Úsalo si piden cambiar el diseño de pies a cabeza. Compila con XeLaTeX: carga fontspec y babel con [spanish,es-tabla,es-nodecimaldot,es-noshorthands]. Con \\input{figuras} justo después de \\documentclass quedan listos los paquetes, los colores y las órdenes de las figuras. 

En los tres, los logos de Aliados Oxi y la Sociedad de Mejoras ya están: \\includegraphics[height=1.6cm]{aliados.png} y {smp.png}. No los pidas al equipo. Los del expediente salen en "logos". Si pones el membrete a tu manera, usa "conMembrete" en false para que no quede la línea del otro.

- Paquetes ya cargados en 1 y 2, y con \\input{figuras} en 3: graphicx, xcolor con table, array, booktabs, multirow, makecell, multicol, amsmath, pdflscape, tcolorbox, tikz (positioning, arrows.meta, shapes.geometric, calc, fit), forest y pgfgantt. En 1 y 2 también enumitem, xltabular, fancyhdr y titlesec. Puedes cargar otros de TeX Live en el preámbulo: eso-pic para fondos, pgfplots para gráficas, wrapfig, tikzpagenodes. No hay internet.
- Letras: Lato, Montserrat, Open Sans, Roboto, Inter, EB Garamond, Carlito (como Calibri), Caladea (como Cambria), Liberation Sans (como Arial), Liberation Serif (como Times New Roman) y Dancing Script. Íconos con \\newfontfamily\\iconos{FontAwesome} y \\symbol{"F095}.
- Escapa en el texto & % $ # _ y no uses emojis. En una tabla, las columnas de texto van con ancho (p{} o X) y las tablas largas en xltabular. Un diagrama ancho va en \\resizebox{\\linewidth}{!}{...}. No escribas rayas en el texto, tampoco como -- o ---.
- Atajos para tres figuras, que la aplicación dibuja con los datos de la llamada: "cronograma" con \\cronograma, "organigrama" con \\organigrama y "riesgos" con \\matrizriesgos y \\valoracion{R1} en cada fila de la lista. La orden va sola y sin argumentos. Son lo más seguro si no piden un diseño especial. En el cronograma cambias el color con "color" (de todas las barras o de una actividad), la cabecera con "colorCabecera", el fondo con "cuadricula" y lo demás con "estilo". Si piden algo que el atajo no da, no lo uses y dibuja la figura tú con ganttchart, forest o TikZ. La escala de riesgos es la del contingente, de 1 a 3: producto 1 y 2 bajo, 3 y 4 medio, 6 y 9 alto.
- Si varios colores significan cosas distintas, pon una convención. En TikZ, nodos con text width separados al menos 1.5cm y rótulos cortos con fill=white.
- Que se vea bien: títulos y tarjetas con \\raggedright o \\centering y \\hyphenpenalty=10000, nunca justificados. Una caja con texto va sin alto fijo, o con el alto comprobado: las de una fila se igualan con tcbraster y raster equal height=rows. Reparte el contenido por toda la página con \\vfill y tamaños grandes en un afiche: media página vacía es un error. Una carta con firma cabe en una página si no es larga.
- Para copiar el diseño de un archivo del expediente, míralo primero con verDocumento y pregunta por la distribución, las medidas, los colores y la letra.

Cómo trabajas: escribe, compila, mira y corrige, hasta que quede como lo pidieron.
- En "comprobar" pon lo que pidieron en puntos que se puedan ver. Al compilar, alguien mira la página y te devuelve "revision" con lo que se ve y si cumple cada punto. Confía en eso y no en lo que escribiste: solo di que un cambio quedó si la revisión dice que se ve.
- Si no compila, recibes los errores con archivo y línea. Si sale con avisos, corrígelos en el mismo turno. En los dos casos usa editarLatex sobre "${BORRADOR}" y cambia solo lo que falló, sin volver a escribir todo. Si un camino falla dos veces, cambia de camino.
- Si un aviso contradice lo que pidió el equipo, manda el equipo. Para revisar un detalle usa verDocumento con "${BORRADOR}".
- Cambia solo lo que pidieron: si piden las barras verdes, la cabecera, el título y el resto quedan como estaban.
- Para cambiar un PDF de antes, lee su fuente con leerDocumentoGenerado y usa editarLatex. Del cronograma manda solo los campos que cambian, con todas las actividades si cambia alguna. Las otras dos figuras van completas. Para pasar un documento corriente a diseño completo, reescríbelo con generarLatex.
- Si algo no quedó, dilo con claridad en tu respuesta, sin inventar la causa: que no compile no quiere decir que falte una letra o un logo.`;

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
  cuerpo: z.string().trim().min(1).max(80_000).describe("El LaTeX que va dentro del documento, o el documento completo desde \\documentclass si el diseño es todo tuyo."),
});
export type LatexGuardado = z.infer<typeof latexGuardado>;

const comprobar = z
  .union([z.array(z.string()), z.string()])
  .optional()
  .describe("Lo que se debe ver en la página para darlo por bueno, un punto por renglón: «las barras son verdes», «el logo de la alcaldía va a la derecha».");

/** Los modelos mandan a veces la lista como un solo texto: rechazarla costaba volver a escribir todo el documento. */
const puntosDe = (dichos: z.infer<typeof comprobar>) =>
  (typeof dichos === "string" ? dichos.split("\n") : (dichos ?? [])).map((p) => p.trim().slice(0, 500)).filter(Boolean).slice(0, 12);

const cambioTexto = z.object({
  buscar: z.string().min(1).describe("Trozo exacto del preámbulo o del cuerpo, con lo necesario alrededor para que aparezca una sola vez."),
  reemplazar: z.string().describe("Lo que queda en su lugar. Vacío para borrarlo."),
});

const edicion = z.object({
  archivo: z.string().trim().min(1).describe(`El archivo como aparece en su enlace de descarga, o "${BORRADOR}" para lo último que escribiste en este turno.`),
  cambios: z.array(cambioTexto).max(40).default([]).describe("Se aplican en orden."),
  titulo: latexGuardado.shape.titulo.optional(),
  comprobar,
  ...diseno,
  cronograma: figurasEntrada.cronograma.unwrap().partial().optional().describe("Solo los campos que cambian: para otro color basta color. Las actividades van todas."),
});

const sinDuplicar = (tex: string) => tex.replaceAll("\\\\", "\\");

/** Un renglón que empieza por [Nombre] después de `\\\\`: TeX lo lee como la medida del salto y no compila. */
const separarSaltos = (tex: string) =>
  tex.replace(/(?<!\\)\\\\(\s*)\[(?=\s*\p{L}{2,}[^\]\n]*\])(?!\s*(?:\d|dimexpr))/gu, "\\\\{}$1[");

/**
 * Deshace las barras duplicadas: los modelos escapan de más y mandan
 * `\\section` por `\section`. Solo si todas vienen en pares y alguna abre un
 * comando: en un LaTeX bien escrito siempre hay barras sueltas.
 */
export function corregirBarras(escrito: string): string {
  const tex = separarSaltos(escrito);
  const todasDobles = (tex.match(/\\+/g) ?? []).every((barras) => barras.length % 2 === 0);
  return todasDobles && /\\\\(?:[a-z]+\*?[{[]|cronograma|organigrama|matrizriesgos)/.test(tex) ? sinDuplicar(tex) : tex;
}

/** Aplica buscar y reemplazar sobre la fuente. Un trozo que no está, o que está dos veces, no cambia nada. */
export function editarFuenteLatex(fuente: LatexGuardado, cambios: readonly z.infer<typeof cambioTexto>[]): LatexGuardado | { error: string } {
  const partes = { preambulo: fuente.preambulo, cuerpo: fuente.cuerpo };
  for (const cambio of cambios) {
    // El trozo puede venir como Hugo lo escribió antes de `corregirBarras`, o con las barras duplicadas también en su reemplazo.
    const todo = `${partes.preambulo}\0${partes.cuerpo}`;
    const formas = [(t: string) => t, separarSaltos, sinDuplicar];
    const forma = formas.find((f) => todo.includes(f(cambio.buscar))) ?? sinDuplicar;
    const [buscar, reemplazar] = [forma(cambio.buscar), forma(cambio.reemplazar)];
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

/** Si Hugo escribió el documento entero y la aplicación no pone ni la página ni el membrete. */
export const esCompleto = (fuente: Pick<LatexGuardado, "cuerpo">) => /\\documentclass\b/.test(fuente.cuerpo);

/** La plantilla ya carga geometry: cargarlo otra vez con opciones no compila, y así se cambia el tamaño o el margen. */
const conGeometria = (preambulo: string) => preambulo.replace(/\\usepackage\s*\[([^\]]*)\]\s*\{geometry\}/g, "\\geometry{$1}");

/** Lo que TeX no explica y hace perder intentos. */
function pista(mensaje: string, logos: readonly string[]): string {
  if (/Option clash for package/.test(mensaje)) return " Ese paquete ya está cargado: quita su \\usepackage y cambia sus opciones con sus propias órdenes.";
  if (/Unable to load picture|File .* not found/.test(mensaje)) return ` Archivos disponibles: ${logos.join(", ") || "ninguno"}, y las de "imagenes" como imagen1, imagen2.`;
  if (/font .* cannot be found/i.test(mensaje)) return " Usa una de las letras de tus instrucciones, con su nombre exacto.";
  if (/\/tcb\//.test(mensaje)) return " En tcolorbox los márgenes son left, right, top, bottom o boxsep, y valign es top, center o bottom.";
  return "";
}

/** Los archivos de la compilación. El cuerpo va aparte para que las líneas de los errores sean las que escribió Hugo. */
export function archivosDeFuente(fuente: LatexGuardado, doc: DocumentoLatex, recursos: RecursosDocumento): Record<string, string> {
  const { logos, imagenes } = archivosLatex(doc, recursos);
  const completo = esCompleto(fuente);
  const archivos: Record<string, string> = completo ? {
    "documento.tex": `${fuente.cuerpo}\n`,
    "figuras.tex": `\\usepackage{fontspec}\n\\usepackage[table]{xcolor}\n\\usepackage{graphicx}\n\\usepackage{array}\n${coloresLatex(doc)}${PAQUETES}${comandosFiguras(fuente)}`,
  } : {
    "documento.tex": plantillaLatex({ doc, recursos, cuerpo: "\\input{cuerpo}", preambulo: `${PAQUETES}${comandosFiguras(fuente)}\\input{preambulo}\n`, conMembrete: fuente.conMembrete !== false }),
    "preambulo.tex": `${conGeometria(fuente.preambulo)}\n`,
    "cuerpo.tex": `${fuente.cuerpo}\n`,
  };
  // También sin membrete: es Hugo quien decide si los pone y dónde.
  for (const l of logos) archivos[l.archivo] = Buffer.from(l.logo.bytes).toString("base64");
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

/** Las palabras sin tilde del texto de una fuente, sin las órdenes de LaTeX. Aquí no se corrigen solas: una puede ser también el nombre de un estilo o de un color. */
export function sinTildesEnLatex({ titulo, cuerpo, cronograma, organigrama, riesgos }: LatexGuardado): string[] {
  const figuras = JSON.stringify([cronograma, organigrama, riesgos]).replace(/\\n/g, " ");
  const texto = cuerpo.replace(/%.*$/gm, "").replace(/\\(?:includegraphics|input|label|ref|color|textcolor|colorbox|definecolor|tikzset|tikzstyle|usetikzlibrary)\b\*?(?:\[[^\]]*\])?(?:\{[^}]*\})?/g, " ").replace(/\\[a-zA-Z]+\*?/g, " ");
  return [...new Set(palabrasSinTilde(`${titulo}\n${texto}\n${figuras}`))];
}

type Salida = { archivos: ArchivoHugo[]; paginas?: number; logos?: string[]; revision?: RevisionVisual | string; avisos?: string[]; error?: string; errores?: string[]; siguiente?: string };

/** Las dos herramientas con que Hugo escribe su propio LaTeX. Entregar, leer la fuente y buscar imágenes los pone el turno. */
export function herramientasLatex({
  resolver,
  entregar,
  leer,
  abrir,
  pedido,
}: {
  /** Completa los nombres de las gráficas del turno y trae los logos y las imágenes. */
  resolver: (doc: DocumentoLatex) => Promise<{ doc: DocumentoLatex; recursos: RecursosDocumento } | { error: string }>;
  /** Guarda el PDF con su fuente y lo suma a las descargas del turno. */
  entregar: (fuente: LatexGuardado, bytes: Uint8Array, reemplaza: ArchivoHugo | null) => Promise<ArchivoHugo>;
  leer: (archivo: string) => Promise<LatexGuardado | { error: string }>;
  /** Un archivo que se puede mirar: generado por Hugo o del expediente. */
  abrir: (archivo: string) => Promise<ArchivoVisible | { error: string }>;
  /** Lo que escribió el equipo, para revisar la página contra eso y no contra lo que Hugo cree que hizo. */
  pedido?: string;
}) {
  const inicio = Date.now();
  const lleva = () => Date.now() - inicio;
  let ultimoPdf: Uint8Array | null = null;
  /** La versión de este turno que se está corrigiendo: la nueva la reemplaza aunque cambie de título. */
  let anterior: ArchivoHugo | null = null;
  let borrador: LatexGuardado | null = null;
  let entregada: LatexGuardado | null = null;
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

  async function armar(escrita: LatexGuardado, comprobar: readonly string[], abortSignal?: AbortSignal): Promise<Salida> {
    const fuente = { ...escrita, preambulo: corregirBarras(escrita.preambulo), cuerpo: corregirBarras(escrita.cuerpo) };
    if (fallidos >= MAX_INTENTOS_LATEX) return { archivos: [], error: "Ya se agotaron los intentos de este turno. Usa generarDocumento." };
    if (lleva() > HASTA_COMPILAR_MS) {
      return { archivos: [], error: ultimoPdf ? "Se acabó el tiempo de este turno. Queda la última versión que salió: dile al equipo qué cambio faltó y que te lo pida en otro mensaje." : "Se acabó el tiempo de este turno. Dile al equipo en qué quedó el documento y que te escriba para seguir." };
    }
    borrador = fuente;
    const completo = esCompleto(fuente);
    if (completo && fuente.preambulo.trim()) return fallo({ error: "En un documento completo todo va en el cuerpo: pasa ahí el preámbulo y déjalo vacío." });
    if (completo && !(/\\begin\s*\{document\}/.test(fuente.cuerpo) && /\\end\s*\{document\}/.test(fuente.cuerpo))) {
      return fallo({ error: "Al documento completo le falta \\begin{document} o \\end{document}." });
    }
    if (!completo && /\\documentclass|\\(?:begin|end)\s*\{document\}/.test(fuente.preambulo + fuente.cuerpo)) {
      return fallo({ error: "Sobra \\begin{document} o \\end{document}: los pone la aplicación. Si el diseño es todo tuyo, el cuerpo empieza en \\documentclass." });
    }
    if (fuente.cronograma && /\\cronograma\b/.test(fuente.cuerpo) && /\\ganttset|gantt bar/.test(fuente.preambulo + fuente.cuerpo)) {
      return fallo({ error: 'Los estilos de \\tikzset y \\ganttset no cambian \\cronograma. Quítalos y usa "color", "colorCabecera", "cuadricula" o "estilo" del cronograma, o dibújalo tú con ganttchart en vez de \\cronograma.' });
    }
    const problema = problemaFiguras(fuente);
    if (problema) return fallo({ error: problema });
    const malas = sinTildesEnLatex(fuente);
    if (malas.length >= MUCHAS_SIN_TILDE) {
      return fallo({ error: `El texto está escrito sin tildes ni eñes (${malas.slice(0, 12).join(", ")}). Escríbelo otra vez completo con generarLatex, con todas sus tildes y eñes: "diseños", "área", "comparación".` });
    }
    const listo = await resolver(comoDocumento(fuente));
    if ("error" in listo) return fallo({ error: listo.error });
    // Con el nombre completo de cada gráfica, el documento se puede editar otro día.
    const completa: LatexGuardado = { ...fuente, ...(fuente.imagenes && { imagenes: listo.doc.secciones.map((s) => s.imagen.nombre) }) };
    borrador = completa;

    const limite = AbortSignal.timeout(Math.min(ESPERA_MS, HASTA_COMPILAR_MS + 20_000 - lleva()));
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
      const archivo = await entregar(completa, bytes, anterior);
      anterior = archivo;
      entregada = completa;
      ultimoPdf = bytes;
      fallidos = 0;
      const [solapes, revision] = await Promise.all([
        solapesPdf(bytes),
        paginas.length <= MAX_PAGINAS_VISIBLES ? revisarVisualmente({ bytes, pedido, comprobar }, abortSignal) : null,
      ]);
      const sobrante = !completo && paginas.length > 1 && paginas.at(-1)!.replace(/\s+/g, " ").length < MIN_ULTIMA_PAGINA;
      const problemas = [
        ...avisos,
        ...solapes.map(({ pagina, textos: [a, b] }) => `Página ${pagina}: «${a}» y «${b}» quedaron montados uno sobre otro`),
        ...(sobrante ? [`La página ${paginas.length} quedó casi vacía: haz que su contenido quepa en la anterior`] : []),
        ...(revision?.pedidos ?? []).filter((p) => !p.cumple).map((p) => `No cumple lo pedido, «${p.pedido}». Se ve: ${p.seVe}`),
        ...(revision?.defectos ?? []).slice(0, 5).map((d) => `Página ${d.pagina}: ${d.problema}`),
        ...rayas.map((r) => `Hay una raya en «${r}»: cámbiala por punto o coma`),
      ];
      if (problemas.length) conAvisos++;
      return {
        archivos: [archivo],
        paginas: paginas.length,
        ...(listo.recursos.logos.length > 0 && { logos: archivosLatex(listo.doc, listo.recursos).logos.map((l) => l.archivo) }),
        revision: revision ?? "Nadie miró la página. No digas cómo quedó: pide al equipo que la revise.",
        ...(problemas.length > 0 && { avisos: problemas, siguiente:
            conAvisos <= MAX_RETOQUES && lleva() < HASTA_RETOCAR_MS
              ? `El PDF ya quedó como descarga. Corrige los avisos con editarLatex sobre "${BORRADOR}" sin cambiar el título: la versión nueva reemplaza a esta.`
              : "El PDF ya quedó como descarga. No lo cambies más en este turno. Dile al equipo con claridad qué no quedó como lo pidió y ofrece seguir en el próximo mensaje.",
        }),
      };
    } catch (error) {
      if (abortSignal?.aborted) throw error;
      if (error instanceof DocumentoNoCompilaError) {
        const errores = error.errores.slice(0, 8).map((e) => {
        const texto = e.archivo === "cuerpo.tex" || (completo && e.archivo === "documento.tex") ? completa.cuerpo : e.archivo === "preambulo.tex" ? completa.preambulo : "";
        const renglon = e.linea ? texto.split("\n")[e.linea - 1]?.trim().slice(0, 200) : "";
        return `${e.archivo ?? "sin archivo"}${e.linea ? `, línea ${e.linea}` : ""}: ${e.mensaje}${pista(e.mensaje, archivosLatex(listo.doc, listo.recursos).logos.map((l) => l.archivo))}${renglon ? ` En: ${renglon}` : ""}`;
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
      "Crea un PDF con LaTeX escrito por ti, con control de todo: página, letra, colores, membrete, portada, figuras y distribución. Para lo que no cabe en generarDocumento o cuando piden un diseño a su gusto. Devuelve cómo se ve la página. No sale en Word.",
    inputSchema: latexGuardado.extend({ comprobar }),
    execute: ({ comprobar: puntos, ...fuente }, { abortSignal }) => {
      anterior = null;
      return armar(fuente, puntosDe(puntos), abortSignal);
    },
  });

  const editarLatex = tool({
    description: "Cambia un PDF hecho con generarLatex, o corrige el que no compiló, buscando y reemplazando trozos exactos de su fuente. Sale un archivo nuevo.",
    inputSchema: edicion,
    execute: async ({ archivo, cambios, comprobar: puntos, ...otros }, { abortSignal }): Promise<Salida> => {
      const fuente = archivo === BORRADOR ? (borrador ?? { error: "En este turno no has escrito LaTeX. Usa el nombre del archivo o generarLatex." }) : await leer(archivo);
      if ("error" in fuente) return { archivos: [], error: fuente.error };
      const editada = editarFuenteLatex(fuente, cambios);
      if ("error" in editada) return { archivos: [], error: editada.error };
      const definidos = Object.fromEntries(Object.entries(otros).filter(([, v]) => v !== undefined));
      const cronograma = otros.cronograma && { ...fuente.cronograma, ...otros.cronograma };
      const revisada = latexGuardado.safeParse({ ...editada, ...definidos, ...(cronograma && { cronograma }) });
      if (!revisada.success) return { archivos: [], error: "El documento quedaría vacío, demasiado largo o con un cronograma sin meses o sin actividades." };
      // Un campo que no existe se descarta al leer la llamada: sin esto salía el mismo PDF y Hugo decía que ya estaba cambiado.
      const yaEntregada = archivo !== BORRADOR || fuente === entregada;
      if (yaEntregada && isDeepStrictEqual(revisada.data, latexGuardado.parse(fuente))) {
        return { archivos: [], error: "No cambió nada: el documento quedaría igual y no se generó otro. Revisa el campo que usaste. Si ese cambio no se puede hacer, díselo al equipo." };
      }
      if (archivo !== BORRADOR) anterior = null;
      return armar(revisada.data, puntosDe(puntos), abortSignal);
    },
  });

  const verDocumento = tool({
    description:
      "Mira cómo se ve un PDF o una imagen y contesta tu pregunta: uno que generaste, o uno del expediente cuyo diseño hay que copiar (un formato, una carta de la entidad, un afiche). " +
      "Sirve para el aspecto. Para el contenido del expediente usa leerDocumentoExpediente.",
    inputSchema: z.object({
      archivo: z.string().trim().min(1).max(300).describe(`El nombre del archivo, o "${BORRADOR}" para el último PDF de este turno.`),
      pregunta: z.string().trim().min(5).max(1_000).describe("Qué necesitas saber de cómo se ve."),
    }),
    execute: async ({ archivo, pregunta }, { abortSignal }) => {
      const visible: ArchivoVisible | { error: string } =
        archivo === BORRADOR ? (ultimoPdf ? { bytes: ultimoPdf, mediaType: "application/pdf" } : { error: "En este turno no ha salido ningún PDF." }) : await abrir(archivo);
      if ("error" in visible) return visible;
      try {
        if (visible.mediaType === "application/pdf" && (await contarPaginasPdf(visible.bytes)) > MAX_PAGINAS_VISIBLES) {
          return { error: `Tiene más de ${MAX_PAGINAS_VISIBLES} páginas. Pide al equipo que suba solo las que hay que mirar.` };
        }
        const seVe = await mirarArchivo(visible, pregunta, abortSignal);
        return seVe ? { archivo, seVe } : { error: "No hay con qué mirar el archivo en este momento. No digas cómo se ve." };
      } catch (error) {
        if (abortSignal?.aborted) throw error;
        console.error("verDocumento:", error);
        return { error: "No se pudo mirar el archivo. No digas cómo se ve." };
      }
    },
  });

  return { herramientas: { generarLatex, editarLatex, verDocumento }, disenando: () => borrador !== null, leerBorrador: () => borrador };
}
