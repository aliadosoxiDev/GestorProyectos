import "server-only";
import { escaparLatex } from "@/lib/latex";
import { archivoDeLogo, estiloDocumento, imagenesDelCuerpo, type DocumentoHugo, type RecursosDocumento } from "./docx-hugo";

/** Cómo se llaman los logos y las imágenes de las secciones dentro de la compilación LaTeX. */
export function archivosLatex(doc: DocumentoHugo, recursos: RecursosDocumento) {
  const logos = recursos.logos.map((logo, i) => ({ logo, archivo: archivoDeLogo(logo, i) }));
  const imagenes = new Map(imagenesDelCuerpo(doc, recursos).map((clave, i) => [clave, `imagen${i + 1}.${recursos.imagenes.get(clave)!.extension}`]));
  return { logos, imagenes };
}

/** Los colores de los documentos de Hugo, con los que también se dibujan las figuras. */
export function coloresLatex(doc: DocumentoHugo) {
  const e = estiloDocumento(doc);
  return String.raw`\definecolor{hugonoche}{HTML}{${e.principal}}
\definecolor{hugogris}{HTML}{64748B}
\definecolor{hugopie}{HTML}{808080}
\definecolor{hugolinea}{HTML}{${e.suave}}
\definecolor{hugotabla}{HTML}{${e.tabla}}
\definecolor{hugotablatext}{HTML}{${e.textoTabla}}
\definecolor{hugonota}{HTML}{FFF2CC}
\definecolor{hugoborde}{HTML}{A6A6A6}
`;
}

/** Tamaño de letra y márgenes del PDF: el normal y los dos con que se intenta que quepa en una página. */
const DIAGRAMACION = {
  normal: { letra: 11, margen: "2.5cm", arriba: "3.2cm", abajo: "2.5cm", interlineado: 1.15, fila: 1.35, seccion: ["14pt", "6pt"] },
  compacta: { letra: 10, margen: "2cm", arriba: "2.9cm", abajo: "1.9cm", interlineado: 1.05, fila: 1.18, seccion: ["9pt", "3pt"] },
  apretada: { letra: 9, margen: "1.8cm", arriba: "2.8cm", abajo: "1.7cm", interlineado: 1, fila: 1.08, seccion: ["6pt", "2pt"] },
} as const;
export type Diagramacion = keyof typeof DIAGRAMACION;

/**
 * El documento LaTeX completo alrededor de un cuerpo: página, letra, colores,
 * membrete y pie. Lo comparten el que arma la app con los datos de
 * `generarDocumento` y el que escribe Hugo con `generarLatex`.
 */
export function plantillaLatex({
  doc,
  recursos,
  diagramacion = "normal",
  cuerpo,
  preambulo = "",
  conMembrete = true,
}: {
  doc: DocumentoHugo;
  recursos: RecursosDocumento;
  diagramacion?: Diagramacion;
  cuerpo: string;
  /** Lo que va justo antes de `\begin{document}`. */
  preambulo?: string;
  conMembrete?: boolean;
}) {
  const d = DIAGRAMACION[diagramacion];
  const e = estiloDocumento(doc);
  const archivos = archivosLatex(doc, recursos);
  const varios = archivos.logos.length > 2;
  const tamLogo = varios ? "height=1.1cm,width=3cm" : `height=1.35cm,width=${archivos.logos.length > 1 ? "4cm" : "5cm"}`;
  const bloqueLogo = archivos.logos.length
    ? archivos.logos.map((l) => `\\includegraphics[${tamLogo},keepaspectratio]{${l.archivo}}`).join("\\hspace{8pt}")
    : `\\textbf{\\color{hugonoche}${escaparLatex(e.entidad)}}`;
  const anchoTexto = e.horizontal ? "10cm" : varios ? "5.5cm" : "7cm";

  const lema = e.lema ? `\\\\[-2pt]{\\footnotesize\\color{hugogris}${escaparLatex(e.lema)}}` : "";
  const encabezado = conMembrete
    ? String.raw`\fancyhead[L]{${bloqueLogo}}
\fancyhead[R]{\begin{tabular}[b]{@{}>{\raggedleft\arraybackslash}p{${anchoTexto}}@{}}\textbf{\small\color{hugonoche}${escaparLatex(e.entidad)}}${lema}\end{tabular}}
\renewcommand{\headrulewidth}{0.8pt}
\renewcommand{\headrule}{{\color{hugonoche}\hrule height\headrulewidth width\headwidth}}
`
    : "\\renewcommand{\\headrulewidth}{0pt}\n";
  return String.raw`\documentclass[${d.letra}pt,letterpaper]{extarticle}
\usepackage[letterpaper,${e.horizontal ? "landscape," : ""}top=${conMembrete ? d.arriba : d.margen},bottom=${d.abajo},left=${d.margen},right=${d.margen},${conMembrete ? "headheight=48pt,headsep=16pt" : "headheight=0pt,headsep=0pt"}]{geometry}
\usepackage{fontspec}
\setmainfont{Lato}
\linespread{${d.interlineado}}
\usepackage[spanish,es-tabla,es-nodecimaldot,es-noquoting,es-noshorthands]{babel}
\usepackage{parskip}
\usepackage{graphicx}
\usepackage[table]{xcolor}
${coloresLatex(doc)}\usepackage{fancyhdr}
\usepackage{lastpage}
\usepackage{titlesec}
\usepackage{enumitem}
\usepackage{array}
\usepackage{xltabular}
\usepackage{needspace}
\newcolumntype{L}[1]{>{\hsize=#1\hsize\linewidth=\hsize\raggedright\arraybackslash}X}
\newcolumntype{R}[1]{>{\hsize=#1\hsize\linewidth=\hsize\raggedleft\arraybackslash}X}
\setlist[itemize]{itemsep=2pt,topsep=4pt,parsep=${diagramacion === "normal" ? "2pt" : "0pt"},leftmargin=1.5em}
\titleformat{\section}{\color{hugonoche}\large\bfseries}{}{0pt}{}[\vspace{2pt}{\color{hugolinea}\titlerule[0.6pt]}]
\titlespacing*{\section}{0pt}{${d.seccion[0]}}{${d.seccion[1]}}
\pagestyle{fancy}
\fancyhf{}
${encabezado}\fancyfoot[L]{\footnotesize\color{hugopie}${escaparLatex(e.pie)}}
\fancyfoot[R]{\footnotesize\color{hugopie}Página \thepage\ de \pageref*{LastPage}}
\renewcommand{\footrulewidth}{0.4pt}
\renewcommand{\footrule}{{\color{hugolinea}\hrule height\footrulewidth width\headwidth\vskip 4pt}}
\newcommand{\altofila}{${d.fila}}
\setlength{\fboxsep}{1.5pt}
\setlength{\emergencystretch}{3em}
${preambulo}\begin{document}
${cuerpo}
\end{document}`;
}
