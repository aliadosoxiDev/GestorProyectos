% Clase de los documentos de formulación de Hugo (documento técnico MGA).
% Compila con XeLaTeX. La usa el servicio de services/latex/ y no se edita desde la app:
% el contenido de cada sección llega como fragmento y la presentación vive aquí.
%
% Datos del proyecto (antes de \begin{document}):
%   \proyecto{...} \nombrecorto{...} \sector{...} \entidad{...} \formulador{...}
%   \responsable{...} \cargo{...} \correo{...} \telefono{...} \gestor{...}
%   \duracion{...} \fecha{...}
% En el cuerpo:
%   \portada, \datosgenerales, \tableofcontents
%   \fuente{...}                         nota de fuente bajo tablas y figuras
%   \figura[ancho]{archivo}{titulo}{fuente}
%   \begin{tablahugo}{titulo}{columnas}{encabezado}{fuente} filas \end{tablahugo}
%   \arbolproblemas{problema}{efectos}{causas}
%   \arbolobjetivos{objetivo}{fines}{medios}
% Los árboles reciben las ramas en sintaxis de forest, con cada texto entre
% llaves: {[{Efecto directo} [{Efecto indirecto}]] [{Otro efecto}]}.
\NeedsTeXFormat{LaTeX2e}
\ProvidesClass{hugo}[2026/12/07 Documentos de formulacion de Hugo]

\LoadClass[11pt,letterpaper]{article}

% --- Idioma y fuentes ---
\RequirePackage{fontspec}
% es-noshorthands: con los atajos de babel, "u da ü y "o da º, y el texto de la
% BD y del agente trae comillas rectas.
\RequirePackage[spanish,es-tabla,es-nodecimaldot,es-noquoting,es-noshorthands]{babel}
\setmainfont{Lato}
\linespread{1.15}

\addto\captionsspanish{%
  \renewcommand\figurename{Ilustración}%
  \renewcommand\contentsname{Tabla de contenido}%
}

% --- Página ---
\RequirePackage[letterpaper,top=3cm,bottom=2.5cm,left=2.5cm,right=2.5cm,headheight=15pt]{geometry}
\RequirePackage{parskip}
\RequirePackage{microtype}
\RequirePackage{graphicx}
\RequirePackage{enumitem}
\setlist{itemsep=2pt,topsep=4pt}

% --- Paleta de Hugo ---
\RequirePackage[table]{xcolor}
\definecolor{hugonoche}{HTML}{072A40}
\definecolor{hugoazul}{HTML}{1D4ED8}
\definecolor{hugocielo}{HTML}{0EA5E9}
\definecolor{hugomarca}{HTML}{CF4931}
\definecolor{hugogris}{HTML}{64748B}

% --- Títulos ---
\RequirePackage{titlesec}
\titleformat{\section}{\color{hugonoche}\Large\bfseries}{\thesection.}{0.6em}{\MakeUppercase}
\titleformat{\subsection}{\color{hugoazul}\large\bfseries}{\thesubsection.}{0.6em}{}
\titleformat{\subsubsection}{\color{hugonoche}\normalsize\bfseries}{\thesubsubsection.}{0.6em}{}
\titleformat{\paragraph}[hang]{\normalsize\bfseries}{\theparagraph.}{0.6em}{}
\titlespacing*{\section}{0pt}{18pt}{8pt}
\titlespacing*{\subsection}{0pt}{14pt}{6pt}
\titlespacing*{\subsubsection}{0pt}{12pt}{4pt}
\titlespacing*{\paragraph}{0pt}{10pt}{4pt}
\setcounter{secnumdepth}{4}
\setcounter{tocdepth}{3}

% --- Datos del proyecto ---
\newcommand\hugo@campo[1]{%
  \expandafter\def\csname hugo@#1\endcsname{}%
  \expandafter\newcommand\csname #1\endcsname[1]{\expandafter\def\csname hugo@#1\endcsname{##1}}%
}
\hugo@campo{proyecto}
\hugo@campo{nombrecorto}
\hugo@campo{sector}
\hugo@campo{entidad}
\hugo@campo{formulador}
\hugo@campo{responsable}
\hugo@campo{cargo}
\hugo@campo{correo}
\hugo@campo{telefono}
\hugo@campo{gestor}
\hugo@campo{duracion}
\hugo@campo{fecha}

% --- Encabezado y pie ---
\RequirePackage{fancyhdr}
\RequirePackage{lastpage}
\pagestyle{fancy}
\fancyhf{}
\fancyhead[L]{\footnotesize\color{hugogris}\hugo@nombrecorto}
\fancyhead[R]{\footnotesize\color{hugogris}Documento técnico}
\fancyfoot[C]{\footnotesize\color{hugogris}Página \thepage\ de \pageref*{LastPage}}
\renewcommand\headrulewidth{0.4pt}
\renewcommand\headrule{{\color{hugocielo}\hrule height\headrulewidth width\headwidth}}

% --- Tablas y figuras ---
\RequirePackage{array}
\RequirePackage{booktabs}
\RequirePackage{xltabular}
\RequirePackage{caption}
\captionsetup{font=small,labelfont={bf,color=hugonoche},labelsep=period,justification=centering,skip=6pt}
\newcolumntype{R}{>{\raggedleft\arraybackslash}X}
\newcolumntype{L}{>{\raggedright\arraybackslash}X}

\newcommand\fuente[1]{{\centering\footnotesize\color{hugogris}Fuente: #1\par}}

\newcommand\figura[4][\linewidth]{%
  \begin{figure}[htbp]
    \centering
    \caption{#3}
    \includegraphics[width=#1]{#2}\par
    \fuente{#4}
  \end{figure}}

% Tabla que se parte entre páginas y repite el encabezado.
% #1 título, #2 columnas (L y R reparten el ancho), #3 encabezado, #4 fuente.
% xltabular recoge el cuerpo hasta \end{tablahugo} y descarta el código de
% cierre, así que la fuente va en el pie de la última página de la tabla.
\NewDocumentEnvironment{tablahugo}{m m m m}{%
  \small
  \rowcolors{2}{}{hugocielo!6}%
  \xltabular{\linewidth}{#2}
  \caption{#1}\\
  \toprule\rowcolor{hugonoche!8}#3\\\midrule\endfirsthead
  \toprule\rowcolor{hugonoche!8}#3\\\midrule\endhead
  \bottomrule
  % parbox y no hbox: una fuente larga (varios documentos) se parte en líneas.
  \noalign{\vskip4pt\parbox{\linewidth}{\centering\footnotesize\color{hugogris}Fuente: #4\par}}
  \endlastfoot
}{%
  \endxltabular
}

% --- Árboles de problemas y de objetivos ---
\RequirePackage{forest}

\forestset{
  hugo caja/.style={
    draw=#1, fill=#1!8, rounded corners=2pt, line width=0.6pt, text width=2.8cm,
    node options={align=center, execute at begin node={\hyphenpenalty=10000\exhyphenpenalty=10000}},
    font=\footnotesize, inner sep=4pt, anchor=center,
  },
  hugo rama/.style={
    for tree={l sep=12pt, s sep=6pt, edge={draw=hugogris, line width=0.5pt}},
  },
}

% Un solo árbol: la raíz es el problema (u objetivo) y crece hacia abajo con las
% causas. Su primer hijo es invisible: se coloca en el centro de la raíz y crece
% hacia arriba con los efectos. Forest no respeta l sep con cajas de varias
% líneas, así que cada distancia se calcula con la altura real de las cajas: las
% causas quedan alineadas por arriba y los efectos por abajo.
% Las líneas van de borde a borde. Forest no dibuja las que llegan a un nodo
% invisible, así que las de los efectos directos se trazan aparte hasta el borde
% superior de la raíz. Todas las cajas se anclan al centro: con otra ancla
% forest mide mal las de varias líneas.
% La raíz se centra entre sus hijos visibles (del segundo al último).
% Si el árbol supera el ancho del texto (p. ej. 6 o más subcausas en paralelo),
% se reduce proporcionalmente hasta \linewidth; si cabe, queda a su tamaño natural.
% #1 color de arriba, #2 color de abajo, #3 texto central, #4 ramas de arriba,
% #5 ramas de abajo.
\newsavebox\hugo@cajaarbol
\newcommand\hugo@arbol[5]{%
  \begin{center}
  \begin{lrbox}{\hugo@cajaarbol}%
  \begin{forest}
    hugo rama,
    for tree={grow=south, hugo caja=#2},
    [{#3}, name=hugo@raiz, text width=9cm, inner sep=7pt,
      node options={align=center, execute at begin node={\hyphenpenalty=10000}},
      font=\small\bfseries, draw=hugonoche, fill=hugonoche, text=white,
      % Cada caja queda a 8 mm de su madre, medidos entre bordes, y la línea se
      % bifurca a mitad de camino.
      for descendants={before computing xy={l/.pgfmath={max_y()-min_y("!u")+8mm}},
        edge path'={(!u.south) -- ++(0,-4mm) -| (.north)}},
      calign=midpoint, calign primary child=2, calign secondary child=-1,
      [, phantom, grow'=north, before computing xy={l=0, s=0},
        for descendants={hugo caja=#1, grow'=north,
          before computing xy={l/.pgfmath={max_y("!u")-min_y()+8mm}},
          edge path'={(!u.north) -- ++(0,4mm) -| (.south)}},
        % Los efectos directos se miden desde el borde superior de la raíz.
        for children={before computing xy={l/.pgfmath={max_y("!r")-min_y()+10mm}}},
        for children={
          tikz={\draw[hugogris, line width=0.5pt]
            (.south) |- ([yshift=5mm]hugo@raiz.north) -| (hugo@raiz.north);},
        }
        #4]
      #5]
  \end{forest}%
  \end{lrbox}%
  \ifdim\wd\hugo@cajaarbol>\linewidth
    \resizebox{\linewidth}{!}{\usebox{\hugo@cajaarbol}}%
  \else
    \usebox{\hugo@cajaarbol}%
  \fi
  \end{center}}

\newcommand\arbolproblemas[3]{\hugo@arbol{hugomarca}{hugoazul}{#1}{#2}{#3}}
\newcommand\arbolobjetivos[3]{\hugo@arbol{hugocielo}{hugoazul}{#1}{#2}{#3}}

% --- Portada y datos generales ---
\newcommand\portada{%
  \begin{titlepage}
    \thispagestyle{empty}
    \begin{tikzpicture}[remember picture,overlay]
      \fill[hugonoche] (current page.north west) rectangle ([yshift=-7cm]current page.north east);
      \fill[hugocielo] ([yshift=-7cm]current page.north west) rectangle ([yshift=-7.25cm]current page.north east);
    \end{tikzpicture}
    \vspace*{0.4cm}
    {\color{white}\large\bfseries DOCUMENTO TÉCNICO\par}
    \vspace{0.3cm}
    {\color{white}\small Metodología General Ajustada (MGA)\par}
    \vspace{6cm}
    {\color{hugonoche}\LARGE\bfseries\raggedright \hugo@proyecto\par}
    \vspace{1.2cm}
    {\color{hugogris}\large \hugo@entidad\par}
    \vspace{0.2cm}
    {\color{hugogris} Sector \hugo@sector\par}
    \vfill
    {\color{hugogris}\small Formulado por \hugo@formulador\hfill \hugo@fecha\par}
  \end{titlepage}}

\newcommand\datosgenerales{%
  \begingroup
  \small
  \renewcommand\arraystretch{1.35}%
  \begin{tabularx}{\linewidth}{>{\bfseries\leavevmode\color{hugonoche}}p{6.5cm} L}
    \toprule
    \rowcolor{hugonoche}\multicolumn{2}{l}{\color{white}\bfseries DATOS GENERALES}\\
    Nombre del proyecto & \hugo@proyecto\\
    Sector & \hugo@sector\\
    Entidad que elabora el proyecto & \hugo@entidad\\
    Nombre responsable & \hugo@responsable\\
    Cargo / Dependencia & \hugo@cargo\\
    Correo electrónico & \hugo@correo\\
    Teléfono & \hugo@telefono\\
    Responsable de gestión del proyecto & \hugo@gestor\\
    Duración del proyecto (en meses) & \hugo@duracion\\
    \bottomrule
  \end{tabularx}
  \endgroup}

% --- Enlaces ---
\RequirePackage[hidelinks,bookmarksnumbered]{hyperref}
\AtBeginDocument{\hypersetup{pdftitle={\hugo@proyecto},pdfauthor={\hugo@formulador}}}
