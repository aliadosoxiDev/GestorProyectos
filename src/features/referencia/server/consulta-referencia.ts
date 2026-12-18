import "server-only";
import type { FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion } from "@/db/schema";
import { esAnexo1, seccionDeLinea } from "../domain/anexo-1";
import type { DocumentoReferencia, IndiceReferencia, PiezaReferencia, UsoReferencia } from "./referencia";

/**
 * Consulta de la biblioteca de referencia bajo demanda: un índice corto para
 * el prompt y la lectura o búsqueda de un documento cuando el modelo la pide.
 * La usa el chat para no cargar la normativa en cada turno. Lo que lee la base
 * está en `indice.ts`; aquí todo es puro y se prueba sin base.
 */

/**
 * Caracteres por lectura: unos 10.000 tokens. Una sección corta del Anexo 1
 * entra en una o dos lecturas, y seis lecturas en un turno no pasan de 60.000.
 */
export const CARACTERES_POR_LECTURA = 30_000;

const formatoNumero = (n: number) => n.toLocaleString("es-CO");

/** Sin tildes, minúsculas y espacios simples: "Educación  Pública" y "educacion publica" coinciden. */
export const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Una línea de tabla de contenido: "4.1 Requisitos ....... 52". No es donde empieza el numeral. */
const ES_INDICE = /\.{4,}/;

const MARCA_PAGINA = /^\[Página (\d+)\]$/;

/**
 * Documentos que el uso puede consultar en la modalidad del proyecto. Con
 * `modalidad` null (chat de cartera, sin proyecto) entran los de todas.
 */
export function documentosConsultables(indice: IndiceReferencia, uso: UsoReferencia, modalidad: Modalidad | null) {
  return indice.documentos.filter(
    (d) => d.usos.includes(uso) && (!modalidad || !d.modalidades || d.modalidades.includes(modalidad)),
  );
}

/** Un documento entero o una sección (`<documento>/<seccion>`) por su id, si el uso lo puede consultar. */
export function resolverPieza(
  indice: IndiceReferencia,
  { uso, modalidad, id }: { uso: UsoReferencia; modalidad: Modalidad | null; id: string },
): PiezaReferencia | null {
  const [docId, seccionId] = id.trim().split("/", 2);
  const doc = documentosConsultables(indice, uso, modalidad).find((d) => d.id === docId);
  if (!doc) return null;
  const base = { tipo: doc.tipo, version: doc.version, sha256: doc.sha256, retirado: Boolean(doc.sincronizacion?.retirado) };
  if (seccionId) {
    const s = doc.secciones?.find((x) => x.id === seccionId);
    if (!s) return null;
    return { ...base, id: `${doc.id}/${s.id}`, titulo: `${doc.titulo}. ${s.titulo}`, paginas: s.paginas, tokens: s.tokens, ruta: s.ruta };
  }
  if (!doc.ruta) return null;
  return { ...base, id: doc.id, titulo: doc.titulo, paginas: null, tokens: doc.tokens, ruta: doc.ruta };
}

/** Todas las piezas consultables: cada documento entero o cada sección de los que se parten. */
export function piezasConsultables(indice: IndiceReferencia, uso: UsoReferencia, modalidad: Modalidad | null): PiezaReferencia[] {
  return documentosConsultables(indice, uso, modalidad).flatMap((d) =>
    d.secciones
      ? d.secciones.map((s) => resolverPieza(indice, { uso, modalidad, id: `${d.id}/${s.id}` })!)
      : d.ruta
        ? [resolverPieza(indice, { uso, modalidad, id: d.id })!]
        : [],
  );
}

const ETIQUETA_TIPO: Record<DocumentoReferencia["tipo"], string> = {
  normativa: "Normativa",
  lista: "Listas de verificación",
  plantilla: "Plantillas y modelos",
  ejemplo: "Ejemplos diligenciados",
  concepto: "Conceptos y notas de Aliados Oxi (conceptos de asesores, como el tributarista, y notas del equipo)",
};

const NOMBRE_MODALIDAD: Record<Modalidad, string> = {
  oxi_reconstruccion: "Obras por Impuestos para la Reconstrucción",
  oxi_tradicional: "Obras por Impuestos",
};

const NOMBRE_OPCION: Record<OpcionVinculacion, string> = { fiducia: "Fiducia", convenio: "Convenio" };
const NOMBRE_FASE: Record<FaseProyecto, string> = { prefactibilidad: "prefactibilidad", factibilidad: "factibilidad" };

/** Opción de vinculación y fase del proyecto. Null en el chat de cartera. */
export type CatalogoProyecto = { opcion: OpcionVinculacion; fase: FaseProyecto } | null;

/** Si el documento es de unas opciones o fases, cuáles: "Fiducia, factibilidad". */
function alcance(d: DocumentoReferencia): string | null {
  if (!d.opciones && !d.fases) return null;
  const opciones = d.opciones?.map((o) => NOMBRE_OPCION[o]).join(" y ");
  const fases = d.fases?.map((f) => NOMBRE_FASE[f]).join(" y ");
  return [opciones, fases].filter(Boolean).join(", ");
}

/** Sin `opciones` o `fases`, el documento vale para todas. */
function esDelCatalogo(d: DocumentoReferencia, catalogo: NonNullable<CatalogoProyecto>): boolean {
  return (!d.opciones || d.opciones.includes(catalogo.opcion)) && (!d.fases || d.fases.includes(catalogo.fase));
}

/** Marca del documento que corresponde a la opción y la fase del proyecto: su lista de verificación o su formato. */
function marcaDeAlcance(d: DocumentoReferencia, catalogo: CatalogoProyecto): string {
  if (!catalogo || !esDelCatalogo(d, catalogo)) return "";
  return d.tipo === "lista" ? " [LISTA DEL PROYECTO]" : " [FORMATO DEL PROYECTO]";
}

/**
 * Índice de la biblioteca para el prompt: id, título, versión, tamaño y para
 * qué sirve cada documento. Marca la sección del Anexo 1 de la línea del
 * proyecto. Ocupa unos pocos miles de tokens y cambia solo con la modalidad, la
 * opción, la fase y la línea, así que entra en el caché. Con `modalidad` null
 * lista todos los documentos y dice a qué modalidad aplica cada uno.
 *
 * Cada modalidad tiene sus listas de la ART (OXI-R, los Anexos 5 y 6 de su
 * Manual, y la ordinaria, los Anexos 7, 10, 20 y 21), y la ordinaria sus
 * cartas de presentación y modelos de costos. Las de otra opción o fase de la
 * misma modalidad no se ocultan: sirven para comparar (por ejemplo, qué cambia
 * si el proyecto pasa a Convenio). Cada una dice a qué opción y fase aplica, y
 * las del proyecto van marcadas con [LISTA DEL PROYECTO] o [FORMATO DEL PROYECTO].
 */
export function indiceParaPrompt(
  indice: IndiceReferencia,
  {
    uso,
    modalidad,
    catalogo,
    linea,
  }: { uso: UsoReferencia; modalidad: Modalidad | null; catalogo: CatalogoProyecto; linea: LineaInversion | null },
): string {
  const docs = documentosConsultables(indice, uso, modalidad);
  const grupos = (Object.keys(ETIQUETA_TIPO) as DocumentoReferencia["tipo"][]).flatMap((tipo) => {
    const delTipo = docs.filter((d) => d.tipo === tipo);
    if (delTipo.length === 0) return [];
    const lineas = delTipo.flatMap((d) => {
      const version = `${d.proyecto ? `, proyecto ${d.proyecto}` : ""}${d.bpin ? `, BPIN ${d.bpin}` : ""}${d.version ? `, versión ${d.version}` : ""}`;
      const soloPara =
        !modalidad && d.modalidades ? ` Solo aplica a ${d.modalidades.map((m) => NOMBRE_MODALIDAD[m]).join(" y ")}.` : "";
      const deAlcance = alcance(d);
      const aplica = deAlcance ? ` Aplica a ${deAlcance}.` : "";
      const marca = deAlcance ? marcaDeAlcance(d, catalogo) : "";
      const retirado = d.sincronizacion?.retirado ? " La ART ya no lo publica en su página: puede no estar vigente." : "";
      const cabeza = `- ${d.id}: ${d.titulo}${version}. ${d.descripcion}${retirado}${soloPara}${aplica}${marca}`;
      if (!d.secciones) return [`${cabeza} (unos ${formatoNumero(d.tokens)} tokens)`];
      return [
        `${cabeza} Se lee por secciones:`,
        ...d.secciones.map((s, _i, todas) => {
          const marca = linea && esAnexo1(d.id) && seccionDeLinea(todas, linea)?.id === s.id ? " [LÍNEA DEL PROYECTO]" : "";
          return `  - ${d.id}/${s.id}: ${s.titulo}, págs. ${s.paginas[0]} a ${s.paginas[1]} (unos ${formatoNumero(s.tokens)} tokens)${marca}`;
        }),
      ];
    });
    return [`${ETIQUETA_TIPO[tipo]}:`, ...lineas];
  });
  const sinLinea = linea
    ? []
    : modalidad
      ? ["El proyecto no tiene línea de inversión registrada: si la pregunta depende de los requisitos sectoriales, pregunta cuál es."]
      : ["Si la pregunta depende de los requisitos sectoriales, usa la línea de inversión del proyecto del que se habla, o pregunta cuál es."];
  const listaDelProyecto = !catalogo
    ? modalidad === null
      ? [
          "Cada lista de verificación, carta de presentación y modelo de costos dice a qué modalidad, opción y fase aplica: usa los del proyecto del que se habla.",
        ]
      : []
    : [
        `El proyecto va por ${NOMBRE_OPCION[catalogo.opcion]} en ${NOMBRE_FASE[catalogo.fase]}. Para lo que exige al proyecto, usa el Manual Operativo de su modalidad y la lista marcada [LISTA DEL PROYECTO]. Las de otra opción o fase sirven solo para comparar: si citas una, di que no es la del proyecto.`,
        ...(modalidad === "oxi_tradicional"
          ? ["Las cartas de presentación y los modelos de costos cambian con la opción y la fase. Para el proyecto, usa los marcados [FORMATO DEL PROYECTO]."]
          : modalidad === "oxi_reconstruccion"
            ? ["La estructura de costos de OXI-R está en la Tabla 3 del Manual OXI-R."]
            : []),
      ];
  return ["=== BIBLIOTECA DE REFERENCIA DE ALIADOS OXI (índice) ===", ...grupos, ...listaDelProyecto, ...sinLinea].join("\n");
}

/** Página en la que está el carácter `pos`: la última marca `[Página N]` antes de él. */
function paginaEn(texto: string, pos: number): number | null {
  const antes = texto.slice(0, pos + 1);
  const marcas = [...antes.matchAll(/^\[Página (\d+)\]$/gm)];
  const ultima = marcas.at(-1);
  if (ultima) return Number(ultima[1]);
  // Antes de la primera marca: la página de esa marca.
  const siguiente = /^\[Página (\d+)\]$/m.exec(texto);
  return siguiente ? Number(siguiente[1]) : null;
}

/** Carácter donde empieza la primera línea que arranca con `buscado` o lo contiene, fuera de la tabla de contenido. */
export function posicionDeTexto(texto: string, buscado: string): number | null {
  const t = normalizar(buscado);
  if (!t) return null;
  const lineas = texto.split("\n");
  const inicios: number[] = [];
  let acc = 0;
  for (const l of lineas) {
    inicios.push(acc);
    acc += l.length + 1;
  }
  const valida = (l: string) => !ES_INDICE.test(l) && !MARCA_PAGINA.test(l.trim());
  const empieza = lineas.findIndex((l) => valida(l) && normalizar(l).startsWith(t));
  if (empieza >= 0) return inicios[empieza];
  const contiene = lineas.findIndex((l) => valida(l) && normalizar(l).includes(t));
  return contiene >= 0 ? inicios[contiene] : null;
}

export type Lectura = {
  texto: string;
  /** Caracteres leídos, base 1, para mostrar "1-30.000 de 95.000". */
  rango: string;
  paginas: string | null;
  /** Desde dónde sigue la próxima lectura, si falta texto. */
  siguiente?: number;
  aviso?: string;
};

/**
 * Un tramo del texto desde `desde` o desde donde aparece `desdeTexto` (un
 * numeral o título), cortado en un salto de línea. Avisa cuánto falta para
 * que el modelo no concluya que algo no está sin haberlo leído.
 */
export function leerTramo(
  texto: string,
  { desde, desdeTexto, max = CARACTERES_POR_LECTURA }: { desde?: number; desdeTexto?: string; max?: number },
): Lectura {
  let inicio = Math.max(0, Math.min(desde ?? 0, texto.length));
  const avisos: string[] = [];
  if (desdeTexto && desde === undefined) {
    const pos = posicionDeTexto(texto, desdeTexto);
    if (pos === null) {
      avisos.push(
        `"${desdeTexto}" no aparece tal cual: se lee desde el inicio. Prueba con buscarEnReferencia o pagina con \`desde\` antes de concluir que no está.`,
      );
    } else {
      inicio = pos;
    }
  }
  return lecturaDeParte(
    { texto: texto.slice(inicio, inicio + max + 1), previo: inicio > 0 ? texto[inicio - 1] : "", inicio, total: texto.length, pagina: paginaEn(texto, inicio) },
    max,
    avisos,
  );
}

/**
 * Un pedazo de un texto largo, para leer sin tenerlo entero: `texto` empieza
 * en `inicio` y trae al menos `max + 1` caracteres (o hasta el final), `previo`
 * es el carácter anterior (o vacío al comienzo), `total` el largo del texto y
 * `pagina` la de `inicio` como la calcula `paginaEn`.
 */
export type ParteDeTexto = { texto: string; previo: string; inicio: number; total: number; pagina: number | null };

/** La lectura de `leerTramo` a partir de un pedazo del texto: da lo mismo que con el texto entero. */
export function lecturaDeParte(parte: ParteDeTexto, max = CARACTERES_POR_LECTURA, avisos: string[] = []): Lectura {
  const { inicio, total } = parte;
  let fin = Math.min(total, inicio + max);
  if (fin < total) {
    const salto = parte.texto.lastIndexOf("\n", fin - inicio);
    if (salto >= 0 && inicio + salto > inicio + max / 2) fin = inicio + salto + 1;
  }
  const tramo = parte.texto.slice(0, fin - inicio);
  // La última marca que termina antes de `fin`, como paginaEn(texto, fin - 1). Con el carácter
  // previo, una marca al comienzo del pedazo solo cuenta si empieza una línea.
  const marcas = [...(parte.previo + tramo).matchAll(/^\[Página (\d+)\]$/gm)];
  const ultima = marcas.at(-1);
  const pagIni = parte.pagina;
  const pagFin = fin - 1 > inicio && ultima ? Number(ultima[1]) : pagIni;
  if (inicio > 0) avisos.push("Esta lectura empieza en la mitad del documento: lo anterior se lee con desde=0.");
  const falta = total - fin;
  if (falta > 0) {
    avisos.push(
      `Faltan ${formatoNumero(falta)} caracteres: llama de nuevo con desde=${fin} antes de concluir que algo no está.`,
    );
  }
  return {
    texto: tramo,
    rango: `${formatoNumero(inicio + 1)}-${formatoNumero(fin)} de ${formatoNumero(total)} caracteres`,
    paginas: pagIni === null ? null : pagIni === pagFin ? `${pagIni}` : `${pagIni} a ${pagFin}`,
    ...(falta > 0 ? { siguiente: fin } : {}),
    ...(avisos.length > 0 ? { aviso: avisos.join(" ") } : {}),
  };
}
