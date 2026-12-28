import "server-only";
import { z } from "zod";
import { escaparLatex } from "@/lib/latex";
import { sinRayas } from "@/lib/texto";
import { esColorOscuro } from "./docx-hugo";

export const COLOR = /^#?[0-9A-Fa-f]{6}$/;

/**
 * Las figuras que Hugo pide con datos y la app escribe en LaTeX. Escritas por el
 * modelo no compilaban (corchetes, llaves) o salían mal: el Gantt sin meses, el
 * organigrama con líneas sobre el texto y la matriz con otra celda y otro color.
 */
export const figurasEntrada = {
  cronograma: z
    .object({
      meses: z.number().int().min(1).max(36),
      color: z.string().regex(COLOR).optional().describe("Color de las barras en hexadecimal, como 2E7D32 para verde. Gris azulado si no se indica."),
      colorCabecera: z.string().regex(COLOR).optional().describe("Fondo de la cabecera de los meses en hexadecimal. La letra sale blanca si es oscuro."),
      cuadricula: z.boolean().optional().describe("false para quitar las líneas punteadas del fondo."),
      estilo: z.string().max(600).optional().describe("Opciones de pgfgantt para cambiar lo demás: bar height=0.8 (grosor, hasta 1), x unit=1.5cm, y unit chart=1cm, bar label font=\\bfseries, title/.append style={draw=none}, bar/.append style={rounded corners=2pt}. Van después de las de la aplicación y mandan sobre ellas."),
      actividades: z
        .array(
          z.object({
            nombre: z.string().trim().min(1).max(80),
            desde: z.number().int().min(1),
            hasta: z.number().int().min(1),
            color: z.string().regex(COLOR).optional().describe("Solo si esta barra va de otro color que las demás."),
          }),
        )
        .min(1)
        .max(30),
    })
    .optional()
    .describe("Cronograma en barras. En el cuerpo se pone con \\cronograma. Meses contados desde 1, ambos incluidos."),
  organigrama: z
    .array(
      z.object({
        nombre: z.string().trim().min(1).max(80).describe("Sin repetir."),
        detalle: z.string().trim().max(120).nullish().describe("Qué hace, en pocas palabras."),
        jefe: z.string().trim().max(80).nullish().describe("El nombre exacto de a quién le responde. Solo el de arriba va sin jefe."),
      }),
    )
    .min(2)
    .max(30)
    .optional()
    .describe("Organigrama. En el cuerpo se pone con \\organigrama. Las relaciones que no son de mando van en texto, debajo."),
  riesgos: z
    .array(z.object({ codigo: z.string().regex(/^[A-Za-z0-9]{1,6}$/), probabilidad: z.number().int().min(1).max(3), impacto: z.number().int().min(1).max(3) }))
    .min(1)
    .max(40)
    .optional()
    .describe("Valoración de cada riesgo, como R1. \\matrizriesgos dibuja la cuadrícula y \\valoracion{R1} pone su producto y su nivel con color en una celda de la lista."),
};
export type FigurasLatex = z.infer<z.ZodObject<typeof figurasEntrada>>;

const hex = (color: string) => color.replace("#", "").toUpperCase();

/** En las opciones de pgf un hexadecimal no es un color: `fill=072A40` pasa a la forma que sí entiende. */
const conColoresHex = (opciones: string) =>
  opciones.replace(/((?:fill|draw|text|color)\s*=\s*|\\color\s*\{)#?([0-9A-Fa-f]{6})(?=\s*[,}\]]|\s*$)/g, (_, antes: string, c: string) => {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
    return antes.startsWith("\\") ? `\\color[RGB]{${r},${g},${b}` : `${antes}{rgb,255:red,${r};green,${g};blue,${b}}`;
  });

const enLinea = (texto: string) => escaparLatex(sinRayas(texto));

/** Lo que no cuadra en los datos de las figuras, o null. */
export function problemaFiguras({ cronograma, organigrama, riesgos }: FigurasLatex): string | null {
  const mala = cronograma?.actividades.find((a) => a.desde > a.hasta || a.hasta > cronograma.meses);
  if (mala) return `En el cronograma, «${mala.nombre}» va del mes ${mala.desde} al ${mala.hasta} y el cronograma tiene ${cronograma!.meses}.`;

  const codigos = riesgos?.map((r) => r.codigo) ?? [];
  const repetido = codigos.find((c, i) => codigos.indexOf(c) !== i);
  if (repetido) return `El riesgo ${repetido} está dos veces.`;

  if (organigrama) {
    const jefes = new Map(organigrama.map((o) => [o.nombre, o.jefe]));
    if (jefes.size < organigrama.length) return "En el organigrama hay dos recuadros con el mismo nombre.";
    if (organigrama.filter((o) => !o.jefe).length !== 1) return "En el organigrama uno solo va sin jefe: el de arriba.";
    for (const { nombre, jefe } of organigrama) {
      if (jefe && !jefes.has(jefe)) return `En el organigrama, el jefe de «${nombre}» es «${jefe}» y ese recuadro no está.`;
      let actual = jefe;
      for (let i = 0; actual && i <= organigrama.length; i++) actual = jefes.get(actual);
      if (actual) return `En el organigrama, «${nombre}» termina respondiéndose a sí mismo.`;
    }
  }
  return null;
}

/**
 * Las ramas de forest y la medida de cada nivel. Los recuadros de un nivel van
 * del mismo alto: con uno más alto que su vecino, la línea que sale del vecino
 * lo atravesaba y sus dependientes parecían del otro.
 */
function dibujarArbol(organigrama: NonNullable<FigurasLatex["organigrama"]>) {
  const niveles: string[][] = [];
  const alto = (nivel: number) => `\\hugoalto${"x".repeat(nivel + 1)}`;
  const rama = (jefe: string | undefined, nivel: number): string =>
    organigrama
      .filter((o) => (o.jefe || undefined) === jefe)
      .map((o) => {
        const texto = `\\textbf{${enLinea(o.nombre)}}${o.detalle ? `\\\\ ${enLinea(o.detalle)}` : ""}`;
        (niveles[nivel] ??= []).push(texto);
        return `[{${texto}}, minimum height=${alto(nivel)} ${rama(o.nombre, nivel + 1)}]`;
      })
      .join(" ");
  const ramas = rama(undefined, 0);
  const medidas = niveles.map((textos, nivel) => `\\hugomax=0pt ${textos.map((t) => `\\hugomide{${t}}`).join("")}\\edef${alto(nivel)}{\\the\\dimexpr\\hugomax+11pt\\relax}%\n`).join("");
  return { ramas, medidas };
}

const falta = (comando: string, dato: string) => `\\newcommand\\${comando}{\\errmessage{Falta el dato ${dato} para usar \\string\\${comando}}}\n`;

/** Las órdenes \cronograma, \organigrama, \matrizriesgos y \valoracion con los datos del documento. */
export function comandosFiguras({ cronograma, organigrama, riesgos }: FigurasLatex): string {
  const arbol = organigrama && dibujarArbol(organigrama);
  const barras = cronograma?.actividades.map((a, i) => `\\ganttbar${a.color ? `[bar/.append style={fill=hugobarra${i + 1}}]` : ""}{${enLinea(a.nombre)}}{${a.desde}}{${a.hasta}}`).join("\\\\\n");

  const colores = cronograma ? [cronograma.color, ...cronograma.actividades.map((a) => a.color)] : [];
  const definidos = colores.map((c, i) => (c ? `\\definecolor{hugobarra${i}}{HTML}{${hex(c)}}\n` : "")).join("") +
    (cronograma?.colorCabecera ? `\\definecolor{hugocabecera}{HTML}{${hex(cronograma.colorCabecera)}}\n` : "");

  return (
    BASE +
    definidos +
    (cronograma
      ? `\\newcommand\\cronograma{\\hugofigura{\\begin{ganttchart}[${cronograma.cuadricula === false ? "" : "hgrid, vgrid, "}x unit=${cronograma.meses > 18 ? "0.8" : "1.1"}cm, y unit title=0.7cm, y unit chart=0.8cm, title height=1, title/.style={fill=${cronograma.colorCabecera ? "hugocabecera" : "hugotabla"}, draw=hugoborde}${cronograma.colorCabecera && esColorOscuro(hex(cronograma.colorCabecera)) ? ", title label font=\\color{white}\\bfseries" : ""}, bar height=0.5, bar/.append style={fill=${cronograma.color ? "hugobarra0" : "hugogris"}, draw=none}${cronograma.estilo?.trim() ? `, ${conColoresHex(cronograma.estilo.trim().replace(/,$/, ""))}` : ""}]{1}{${cronograma.meses}}
\\gantttitle{Mes}{${cronograma.meses}}\\\\
\\gantttitlelist{1,...,${cronograma.meses}}{1}\\\\
${barras}
\\end{ganttchart}}}\n`
      : falta("cronograma", "cronograma")) +
    (arbol ? `\\newcommand\\organigrama{${arbol.medidas}\\hugofigura{\\begin{forest}\n${ESTILO_ARBOL}\n${arbol.ramas}\n\\end{forest}}}\n` : falta("organigrama", "organigrama")) +
    (riesgos ? matriz(riesgos) : falta("matrizriesgos", "riesgos") + falta("valoracion", "riesgos"))
  );
}

// Una figura más ancha que la página se reduce. Una que cabe queda a su tamaño.
const BASE = String.raw`\newdimen\hugomax
\newcommand\hugomide[1]{\sbox0{\parbox{3.4cm}{\centering\small\hyphenpenalty=10000 #1}}\ifdim\dimexpr\ht0+\dp0\relax>\hugomax \hugomax=\dimexpr\ht0+\dp0\relax\fi}
\newsavebox\hugocajafigura
\newcommand\hugofigura[1]{\begin{center}\begin{lrbox}{\hugocajafigura}#1\end{lrbox}%
\ifdim\wd\hugocajafigura>\linewidth\resizebox{\linewidth}{!}{\usebox{\hugocajafigura}}\else\usebox{\hugocajafigura}\fi\end{center}}
\definecolor{hugobajo}{HTML}{C6E0B4}
\definecolor{hugomedio}{HTML}{FFE699}
\definecolor{hugoalto}{HTML}{F4B183}
`;

const ESTILO_ARBOL = String.raw`for tree={draw=hugogris, fill=hugotabla!50, rounded corners=2pt, text width=3.4cm,
  node options={align=center, execute at begin node={\hyphenpenalty=10000}}, font=\small, inner sep=5pt, anchor=center,
  parent anchor=south, child anchor=north, l sep=10mm, s sep=5mm, edge={draw=hugogris, line width=0.8pt},
  edge path={\noexpand\path[\forestoption{edge}] (!u.parent anchor) -- ++(0,-5mm) -| (.child anchor)\forestoption{edge label};}},`;

/** La escala de `nivelDe` en features/presupuesto/domain/riesgos.ts: 6 o más es alto, 3 o 4 es medio. */
const nivel = (producto: number) => (producto >= 6 ? "alto" : producto >= 3 ? "medio" : "bajo");

function matriz(riesgos: NonNullable<FigurasLatex["riesgos"]>): string {
  const fila = (p: number, nombre: string) =>
    `${p} ${nombre}` +
    [1, 2, 3]
      .map((i) => ` & \\cellcolor{hugo${nivel(p * i)}}${riesgos.filter((r) => r.probabilidad === p && r.impacto === i).map((r) => r.codigo).join(", ")}`)
      .join("") +
    "\\\\\\hline";
  const valores = riesgos.map(({ codigo, probabilidad, impacto }) => {
    const n = nivel(probabilidad * impacto);
    return `\\expandafter\\newcommand\\csname hugoriesgo${codigo}\\endcsname{\\cellcolor{hugo${n}}${probabilidad * impacto}, ${n}}`;
  });
  return `${valores.join("\n")}
\\makeatletter
\\newcommand\\valoracion[1]{\\@ifundefined{hugoriesgo#1}{\\errmessage{El riesgo #1 no está en los datos de riesgos}}{\\csname hugoriesgo#1\\endcsname}}
\\makeatother
\\newcommand\\matrizriesgos{\\begin{center}\\renewcommand\\arraystretch{1.8}%
\\begin{tabular}{|>{\\bfseries}l|*{3}{>{\\centering\\arraybackslash}m{3.6cm}|}}\\hline
\\multirow{2}{*}{Probabilidad} & \\multicolumn{3}{c|}{\\textbf{Impacto}}\\\\\\cline{2-4}
 & \\textbf{1 Bajo} & \\textbf{2 Medio} & \\textbf{3 Alto}\\\\\\hline
${fila(3, "Alta")}
${fila(2, "Media")}
${fila(1, "Baja")}
\\end{tabular}\\end{center}}
`;
}
