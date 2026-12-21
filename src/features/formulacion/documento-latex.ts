import type { ArbolDocumento, BloqueDocumento, CapituloDocumento, DocumentoTecnico, RamaArbol } from "@/db/schema";
import { CAPITULOS, type Capitulo } from "./domain/capitulos";
import { escaparLatex, escaparLatexParrafos } from "@/lib/latex";
import { sinRayas } from "@/lib/texto";

/**
 * Convierte el documento técnico que redactó el agente, ya resuelto con los
 * datos del proyecto (`documentoConDatos`), en la fuente LaTeX que compila el
 * servicio con la clase `hugo`. Todo el texto pasa por
 * `escaparLatex`: lo único que el modelo decide es el contenido, nunca un
 * comando de TeX.
 */

/** Datos de la portada y de la tabla de datos generales. */
export type DatosPortada = {
  proyecto: string;
  sector: string;
  entidad: string;
  formulador: string;
  responsable: string;
  cargo: string;
  correo: string;
  telefono: string;
  gestor: string;
  fecha: string;
};

/** `**frase**` en negrita. Va después de escapar: el asterisco no es especial en TeX. */
const negritas = (t: string) => t.replace(/\*\*([^*\n]+?)\*\*/g, "\\textbf{$1}");

/** Emojis y pictogramas: la fuente del documento no los tiene y saldrían como cajas vacías. */
const PICTOGRAMAS = /\p{Extended_Pictographic}\uFE0F?/gu;

const enLinea = (t: string) => negritas(escaparLatex(sinRayas(t.replace(PICTOGRAMAS, ""))));
const parrafos = (t: string) => negritas(escaparLatexParrafos(sinRayas(t.replace(PICTOGRAMAS, ""))));

/** Una celda es numérica si solo trae cifras, signos y separadores: se alinea a la derecha. */
const NUMERICA = /^[\s$\d.,%()+\-]+$/;

function tabla({ titulo, columnas, filas, fuente }: Extract<BloqueDocumento, { tipo: "tabla" }>): string {
  const n = columnas.length;
  if (n === 0 || filas.length === 0) return "";
  // Cada fila con tantas celdas como columnas: una de más o de menos no compila.
  const celdas = filas.map((f) => Array.from({ length: n }, (_, i) => f[i] ?? ""));
  const alineacion = columnas
    .map((_, i) => {
      const valores = celdas.map((f) => f[i].trim()).filter(Boolean);
      return valores.length > 0 && valores.every((v) => NUMERICA.test(v)) ? "R" : "L";
    })
    .join(" ");
  const encabezado = columnas.map((c) => `\\textbf{${enLinea(c)}}`).join(" & ");
  const cuerpo = celdas.map((f) => `  ${f.map(enLinea).join(" & ")} \\\\`).join("\n");
  const tablaLatex = [
    `\\begin{tablahugo}{${enLinea(titulo)}}{${alineacion}}%`,
    `  {${encabezado}}%`,
    `  {${enLinea(fuente) || "Elaboración propia"}}`,
    cuerpo,
    "\\end{tablahugo}",
  ].join("\n");
  return n > 6 ? `{\\setlength{\\tabcolsep}{3pt}\n${tablaLatex}}` : tablaLatex;
}

/** Ramas en la sintaxis de forest: `[{Directo} [{Indirecto}]] [{Otro}]`. */
const ramas = (lista: RamaArbol[]) =>
  lista
    .filter((r) => r.texto.trim())
    .map((r) => `[{${enLinea(r.texto)}}${r.hijos.filter((h) => h.trim()).map((h) => ` [{${enLinea(h)}}]`).join("")}]`)
    .join(" ");

export function arbol(cual: "problemas" | "objetivos", datos: ArbolDocumento): string {
  const centro = enLinea(datos.centro);
  const efectos = ramas(datos.efectos);
  const causas = ramas(datos.causas);
  // En hugo.cls la raíz se alinea con su segundo hijo (la primera causa): sin causas forest no compila.
  if (!centro || !efectos || !causas) return "";
  const comando = cual === "problemas" ? "\\arbolproblemas" : "\\arbolobjetivos";
  return [
    "\\begin{figure}[htbp]",
    "  \\centering",
    `  \\caption{${cual === "problemas" ? "Árbol de problemas" : "Árbol de objetivos"}}`,
    `  ${comando}`,
    `    {${centro}}`,
    `    {${efectos}}`,
    `    {${causas}}`,
    "  \\fuente{Elaboración propia}",
    "\\end{figure}",
  ].join("\n");
}

type Arboles = Pick<DocumentoTecnico, "arbolProblemas" | "arbolObjetivos">;

function bloque(b: BloqueDocumento, arboles: Arboles): string {
  switch (b.tipo) {
    case "parrafo":
      return parrafos(b.texto);
    case "lista": {
      const items = b.items.filter((i) => i.trim());
      if (items.length === 0) return "";
      return ["\\begin{itemize}", ...items.map((i) => `  \\item ${enLinea(i)}`), "\\end{itemize}"].join("\n");
    }
    case "tabla":
      return tabla(b);
    case "arbol": {
      const datos = b.cual === "problemas" ? arboles.arbolProblemas : arboles.arbolObjetivos;
      return datos ? arbol(b.cual, datos) : "";
    }
    // Llega resuelta en tablas (`documentoConDatos`): si no, no hay datos con que armarla.
    case "vista":
      return "";
  }
}

const COMANDO_NIVEL = { 2: "subsection", 3: "subsubsection", 4: "paragraph" } as const;

/** Árbol que va en cada capítulo si el agente no dijo dónde. */
const ARBOL_DEL_CAPITULO: Partial<Record<Capitulo["id"], "problemas" | "objetivos">> = {
  problema: "problemas",
  objetivos: "objetivos",
};

function capitulo(c: Capitulo, contenido: CapituloDocumento | undefined, arboles: Arboles): string {
  const estrella = c.numerado ? "" : "*";
  const partes = [`\\section${estrella}{${c.titulo}}`];
  if (!c.numerado) partes.push(`\\addcontentsline{toc}{section}{${c.titulo}}`);
  if (!contenido || (contenido.bloques.length === 0 && contenido.apartados.length === 0)) {
    partes.push("Capítulo pendiente de redacción.");
    return partes.join("\n\n");
  }

  const todos = [...contenido.bloques, ...contenido.apartados.flatMap((a) => a.bloques)];
  const render = (b: BloqueDocumento) => bloque(b, arboles);
  partes.push(...contenido.bloques.map(render));
  for (const a of contenido.apartados) {
    partes.push(`\\${COMANDO_NIVEL[a.nivel]}${estrella}{${enLinea(a.titulo)}}`, ...a.bloques.map(render));
  }

  const cual = ARBOL_DEL_CAPITULO[c.id];
  const datos = cual && (cual === "problemas" ? arboles.arbolProblemas : arboles.arbolObjetivos);
  if (cual && datos && !todos.some((b) => b.tipo === "arbol" && b.cual === cual)) partes.push(arbol(cual, datos));

  return partes.filter(Boolean).join("\n\n");
}

/** Largo máximo del nombre en el encabezado de las páginas. */
const MAX_NOMBRE_CORTO = 60;

const recortar = (texto: string) =>
  texto.length <= MAX_NOMBRE_CORTO ? texto : `${texto.slice(0, MAX_NOMBRE_CORTO - 1).trimEnd()}…`;

/** El nombre corto del agente, o el del proyecto recortado si no lo dio o lo dejó por confirmar. */
export function nombreCorto(propuesto: string, proyecto: string): string {
  const limpio = propuesto.trim();
  return recortar(limpio && !/confirmar|definir/i.test(limpio) ? limpio : proyecto);
}

/** La fuente completa del documento técnico, en un solo archivo. */
export function documentoLatex(datos: DatosPortada, documento: DocumentoTecnico): string {
  const porId = new Map(documento.capitulos.map((c) => [c.id, c]));
  const campo = (comando: string, valor: string) => `\\${comando}{${enLinea(valor) || "Por definir"}}`;

  return [
    "% Generado por Hugo a partir del documento que redactó el agente formulador.",
    "\\documentclass{hugo}",
    "",
    campo("proyecto", datos.proyecto),
    campo("nombrecorto", nombreCorto(documento.nombreCorto, datos.proyecto)),
    campo("sector", datos.sector),
    campo("entidad", datos.entidad),
    campo("formulador", datos.formulador),
    campo("responsable", datos.responsable),
    campo("cargo", datos.cargo),
    campo("correo", datos.correo),
    campo("telefono", datos.telefono),
    campo("gestor", datos.gestor),
    campo("duracion", documento.duracionMeses ? String(documento.duracionMeses) : "Por definir"),
    campo("fecha", datos.fecha),
    "",
    "\\begin{document}",
    "",
    "\\portada",
    "\\datosgenerales",
    "\\tableofcontents",
    "\\clearpage",
    "",
    ...CAPITULOS.map((c) => capitulo(c, porId.get(c.id), documento) + "\n"),
    "\\end{document}",
    "",
  ].join("\n");
}
