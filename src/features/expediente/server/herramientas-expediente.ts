import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { buscadorDe } from "@/lib/ai/recuperacion";
import { normalizarNombre } from "../domain/organizar-expediente";
import { calcularTabla, conFilas, tieneFilasCon, type ResultadoCalculo } from "../domain/calculo-tablas";
import { cruzarTablas, tablasDelCuadro } from "../domain/cruce-tablas";
import { encabezadosDe, tablasCon, tablasEnCeldas, type TablaEnCeldas } from "../domain/tablas";
import { buscarFragmentos } from "./buscar-fragmentos";
import {
  AVISO_DE_HUGO, documentoPorNombre, herramientaLeerDocumento,
  type DocumentoConMetadatos, type ExpedienteBuscable, type VersionBuscable,
} from "./leer-documento-expediente";

/** Cuántos nombres de documentos sin texto se listan en el aviso. */
const MAX_SIN_TEXTO_LISTADOS = 10;

/** Cuántos pasajes de los documentos que escribió Hugo acompañan a los originales. */
const MAX_DE_HUGO = 3;

/** El aviso de los documentos que la búsqueda no vio, o nada si los vio todos. */
function avisoSinTexto(sinTexto: readonly string[]) {
  if (!sinTexto.length) return {};
  const listados = sinTexto.slice(0, MAX_SIN_TEXTO_LISTADOS).join(", ");
  const resto = sinTexto.length > MAX_SIN_TEXTO_LISTADOS ? ` y ${sinTexto.length - MAX_SIN_TEXTO_LISTADOS} más` : "";
  return {
    documentosSinTexto:
      `${sinTexto.length} ${sinTexto.length === 1 ? "documento no entró" : "documentos no entraron"} en la búsqueda porque no tienen texto extraído o legible: ${listados}${resto}. ` +
      "Si la pregunta depende de ellos, ábrelos con leerDocumentoExpediente antes de decir que algo no está.",
  };
}

/** Un resultado de la búsqueda: el texto literal de un pedazo del documento. */
type Pasaje = { titulo: string; pagina: number | null; fragmento: string };

/**
 * Búsqueda BM25 en el texto extraído del expediente. La usan el chat de
 * proyecto y los agentes de fase: con cientos de archivos es la forma de
 * encontrar un dato sin abrirlos uno por uno. Con `indexadas` busca en
 * Postgres (`buscarFragmentos`). Si no, en memoria: el índice se arma en la
 * primera búsqueda del turno y se reutiliza en las siguientes. `sinTexto` son
 * los documentos que la búsqueda no ve (ver `expedienteBuscable`). `registrar`
 * recibe los pasajes que ve Hugo, para que pueda citarlos.
 */
export function herramientaBuscarEnExpediente({ buscables, sinTexto, indexadas, completarIndice, textos }: ExpedienteBuscable, registrar?: (pasajes: Pasaje[]) => void) {
  const buscadores = new Map<string, Promise<ReturnType<typeof buscadorDe>>>();
  const anotados = <R extends { resultados: readonly Pasaje[] }>(hallado: R) => {
    registrar?.([...hallado.resultados]);
    return hallado;
  };
  /**
   * Busca en una selección: en Postgres si todo está indexado (o se pudo
   * completar el índice), si no en memoria, indexado la primera vez y
   * reutilizado en el turno.
   */
  async function buscarCon(clave: string, seleccion: VersionBuscable[], consulta: string, max?: number) {
    const enPostgres = indexadas ?? (await completarIndice?.());
    if (enPostgres) {
      const ids = new Set(seleccion.map((v) => v.versionId));
      return anotados(await buscarFragmentos(enPostgres.filter((v) => ids.has(v.versionId)), consulta, max));
    }
    let buscar = buscadores.get(clave);
    if (!buscar) buscadores.set(clave, (buscar = textos(seleccion).then((cargados) => buscadorDe(cargados))));
    return anotados(await (await buscar)(consulta, max));
  }
  // Lo que escribió Hugo va aparte: repite los datos de los originales con las
  // mismas palabras de la pregunta y les quitaba el puesto en los resultados.
  const originales = buscables.filter((v) => !v.deHugo);
  const deHugo = buscables.filter((v) => v.deHugo);
  async function buscarEnTodo(consulta: string) {
    if (!originales.length || !deHugo.length) {
      const hallado = await buscarCon("", buscables, consulta);
      return deHugo.length && hallado.resultados.length ? { ...hallado, aviso: AVISO_DE_HUGO } : hallado;
    }
    const [hallado, propio] = await Promise.all([
      buscarCon("originales", originales, consulta),
      buscarCon("hugo", deHugo, consulta, MAX_DE_HUGO),
    ]);
    return { ...hallado, ...(propio.resultados.length && { escritosPorHugo: propio.resultados }) };
  }
  // Los mismos nombres que acepta leerDocumentoExpediente (sin tildes, sin
  // extensión o una parte), más el id de un resultado anterior.
  const elegibles = [
    ...buscables.map((v) => ({ nombre: v.titulo, version: v as VersionBuscable | null })),
    ...sinTexto.map((nombre) => ({ nombre, version: null })),
  ];
  function elegirDocumento(documento: string) {
    const porId = buscables.find((v) => v.documento === documento);
    return porId ? { doc: { nombre: porId.titulo, version: porId } } : documentoPorNombre(elegibles, documento);
  }
  return tool({
    description: "Busca por palabras y conceptos en el texto extraído del proyecto, incluso en secciones fuera del mensaje inicial. Cita título y página. Un resultado parecido requiere comprobar el contexto. Si sinCobertura trae palabras, ningún resultado las contiene. Dilo y no presentes los resultados como respuesta completa. Si trae documentosSinTexto, esos archivos no se buscaron. En escritosPorHugo van aparte los pasajes de certificados, cotizaciones y formatos que escribiste tú: no son la fuente de un dato.",
    inputSchema: z.object({
      consulta: z.string().trim().min(2).max(300),
      documento: z.string().optional().describe("Para buscar en un solo documento: el id de un resultado anterior o su nombre (del inventario, sin tildes ni extensión también sirve)"),
    }),
    execute: async ({ consulta, documento }) => {
      if (!documento) {
        if (!buscables.length) return { resultados: [], aviso: "No hay texto extraído en este expediente", ...avisoSinTexto(sinTexto) };
        return { ...(await buscarEnTodo(consulta)), ...avisoSinTexto(sinTexto) };
      }
      const elegido = elegirDocumento(documento);
      if ("candidatos" in elegido) {
        return elegido.candidatos.length
          ? { resultados: [], aviso: "Ese nombre coincide con varios documentos. Elige uno y pásalo completo, o busca sin documento.", candidatos: elegido.candidatos }
          : { resultados: [], aviso: "Ese documento no está en el expediente. Usa un nombre del inventario o busca sin documento." };
      }
      const { version, nombre } = elegido.doc;
      if (!version) return { resultados: [], ...avisoSinTexto([nombre]) };
      return { ...(await buscarCon(version.versionId, [version], consulta)), ...(version.deHugo && { aviso: AVISO_DE_HUGO }) };
    },
  });
}

/**
 * Por qué una tabla que coincide con el encabezado no trajo filas. Con
 * `filas: "QUINCHIA"` en la serie de encuestas ninguna fila dice el
 * municipio, que va en el nombre del archivo: Hugo concluía que no había
 * tablas y leía el documento entero por tramos.
 */
function avisoSinFilas(filas: string, sinFilas: readonly string[]) {
  const buscado = normalizarNombre(filas);
  const porNombre = sinFilas.filter((n) => normalizarNombre(n).includes(buscado));
  return porNombre.length
    ? `Las tablas de sinFilas coinciden con el encabezado, pero ninguna fila contiene "${filas}". Eso está en el nombre del documento: pide documentos "${porNombre[0]}" sin filas.`
    : `Las tablas de sinFilas coinciden con el encabezado, pero ninguna fila contiene "${filas}". Pide otras palabras en filas o quítalas.`;
}

/** Caracteres de tablas que devuelve una llamada: unos 15.000 tokens. */
export const MAX_CARACTERES_TABLAS = 60_000;
/** Documentos que abarca una llamada: una serie por municipio cabe de sobra. */
const MAX_DOCUMENTOS_TABLAS = 40;
/**
 * Caracteres de texto que una llamada de tablas lee de Postgres y recorre. El
 * primer documento entra aunque pase el tope: si no, un libro grande pedido
 * por su nombre no se podría consultar. Sin tope, una parte del nombre como
 * "xlsx" cargaba todos los libros, catálogos de 11 millones incluidos.
 */
export const MAX_CARACTERES_LEIDOS_TABLAS = 2_000_000;

/** Los primeros documentos que caben en los topes de una llamada, y los que quedan fuera. */
export function dentroDelTope<D extends { version: { caracteres: number } }>(elegidos: readonly D[]) {
  let leidos = 0;
  const dentro: D[] = [];
  for (const e of elegidos) {
    if (dentro.length && (dentro.length >= MAX_DOCUMENTOS_TABLAS || leidos + e.version.caracteres > MAX_CARACTERES_LEIDOS_TABLAS)) break;
    leidos += e.version.caracteres;
    dentro.push(e);
  }
  return { dentro, fuera: elegidos.slice(dentro.length) };
}

/** Los documentos cuyo nombre, sin tildes ni mayúsculas, contiene lo pedido: uno solo o toda una serie. */
export function documentosQueContienen<D extends { nombre: string }>(documentos: readonly D[], nombre: string) {
  const buscado = normalizarNombre(nombre);
  if (!buscado) return [];
  const exacto = documentos.filter((d) => d.nombre === nombre.trim());
  return exacto.length ? exacto : documentos.filter((d) => normalizarNombre(d.nombre).includes(buscado));
}

/**
 * Los documentos con texto cuyo nombre contiene lo pedido, con su texto
 * leído de Postgres (hasta `MAX_DOCUMENTOS_TABLAS` y
 * `MAX_CARACTERES_LEIDOS_TABLAS`), los que quedan fuera por esos topes y los
 * del nombre que no tienen texto.
 */
async function documentosConTexto({ buscables, sinTexto, textos }: ExpedienteBuscable, documentos: string) {
  const { unicos, copias } = sinTextoRepetido(documentosQueContienen(buscables.map((v) => ({ nombre: v.titulo, version: v })), documentos));
  const { dentro, fuera } = dentroDelTope(unicos);
  const leidos = new Map((await textos(dentro.map((e) => e.version))).map((t) => [t.documento, t.texto]));
  return {
    elegidos: dentro.flatMap((e) => {
      const texto = leidos.get(e.version.documento);
      return texto ? [{ nombre: e.nombre, texto }] : [];
    }),
    fuera: fuera.map((d) => d.nombre),
    sinTexto: documentosQueContienen(sinTexto.map((nombre) => ({ nombre })), documentos).map((d) => d.nombre),
    copias,
  };
}

/**
 * Deja una sola versión de cada texto. Con Risaralda, "232.amp-conectividad4g"
 * traía el libro y su copia "(2)": la serie sumaba cada tabla dos veces.
 */
export function sinTextoRepetido<D extends { nombre: string; version: { huella: string | null } }>(elegidos: readonly D[]) {
  const primero = new Map<string, string>();
  const unicos: D[] = [];
  const copias: { documento: string; igualA: string }[] = [];
  for (const e of elegidos) {
    const igualA = e.version.huella ? primero.get(e.version.huella) : undefined;
    if (igualA) {
      copias.push({ documento: e.nombre, igualA });
      continue;
    }
    if (e.version.huella) primero.set(e.version.huella, e.nombre);
    unicos.push(e);
  }
  return { unicos, copias };
}

/** El aviso de las copias que no se leyeron ni se sumaron, o nada. */
function avisoCopias(copias: readonly { documento: string; igualA: string }[]) {
  if (!copias.length) return {};
  return {
    copias,
    avisoCopias: "Estos documentos tienen el mismo texto que otro de la serie: no se leyeron ni se sumaron para no contarlos dos veces.",
  };
}

/**
 * Todas las tablas que coinciden con un encabezado, en un documento o en una
 * serie completa (todas las encuestas por municipio). La búsqueda devuelve
 * ocho fragmentos y una lectura 30.000 caracteres: para contar o comparar
 * respuestas de formularios repetidos Hugo veía solo una parte y la daba por
 * el total. Las filas vacías se quitan.
 */
export function herramientaTablasExpediente(expediente: ExpedienteBuscable) {
  return tool({
    description:
      "Devuelve completas todas las tablas que coinciden con un encabezado, en un documento o en todos los que comparten una parte del nombre (por ejemplo, todas las encuestas por municipio). " +
      "Úsala para contar, sumar o comparar respuestas de formularios o cuadros repetidos: buscarEnExpediente solo trae algunos fragmentos. " +
      "Las filas vacías se quitan, así que una tabla con solo encabezados es un formulario sin diligenciar. " +
      "Para comparar las filas de dos cuadros no las leas: usa cruzarTablasExpediente. " +
      "Una tabla larga se corta: para una hoja de cálculo, pasa en filas lo que distingue las que necesitas (un municipio, una sede, un código). " +
      "Si trae `pendientes`, no cupieron: pide esos documentos en otra llamada antes de dar totales. " +
      "En sinTablas van los documentos sin una tabla que coincida: si tienen tablas, trae sus encabezados; vuelve a pedirlas con esas palabras (en hojas de cálculo suelen ser siglas) y no digas que el documento no tiene tablas. Revisa también documentosSinTexto.",
    inputSchema: z.object({
      documentos: z.string().trim().min(2).max(200).describe("Nombre del documento o la parte común de una serie, como sale en el inventario (por ejemplo 'ENCUESTA DIAGNÓSTICA_F')."),
      encabezado: z.string().trim().min(3).max(200).describe("Palabras que aparecen en la tabla o en la pregunta o título que la presenta (por ejemplo 'nivel de velocidad')."),
      filas: z.string().trim().min(2).max(200).optional().describe("Para tablas largas, como una hoja de cálculo: solo el encabezado y las filas que contienen estas palabras (por ejemplo 'LA VIRGINIA')."),
    }),
    execute: async ({ documentos, encabezado, filas }) => {
      const { elegidos, fuera, sinTexto: sinTextoElegidos, copias } = await documentosConTexto(expediente, documentos);
      if (!elegidos.length) {
        return sinTextoElegidos.length
          ? { documentos: [], ...avisoSinTexto(sinTextoElegidos) }
          : { documentos: [], aviso: "Ningún documento del expediente tiene ese nombre. Usa un nombre o una parte del nombre del inventario." };
      }
      const resultado: { documento: string; tablas: ReturnType<typeof tablasCon> }[] = [];
      const sinTablas: { documento: string; tablas: number; encabezados?: string[] }[] = [];
      const sinFilas: string[] = [];
      const pendientes: string[] = [];
      let usados = 0;
      for (const { nombre, texto } of elegidos) {
        const tablas = tablasCon(texto, encabezado, filas);
        if (!tablas.length && filas && tablasCon(texto, encabezado).length) {
          sinFilas.push(nombre);
          continue;
        }
        if (!tablas.length) {
          const { tablas: total, encabezados } = encabezadosDe(texto);
          sinTablas.push(total ? { documento: nombre, tablas: total, encabezados } : { documento: nombre, tablas: 0 });
          continue;
        }
        const largo = tablas.reduce((total, t) => total + t.titulo.length + t.tabla.length, 0);
        // El primero entra aunque sea largo: si no, la llamada no devolvería nada.
        if (resultado.length && usados + largo > MAX_CARACTERES_TABLAS) {
          pendientes.push(nombre);
          continue;
        }
        usados += largo;
        resultado.push({ documento: nombre, tablas });
      }
      pendientes.push(...fuera);
      return {
        documentos: resultado,
        ...(sinFilas.length && { sinFilas, avisoFilas: avisoSinFilas(filas!, sinFilas) }),
        ...(sinTablas.length && { sinTablas }),
        ...(pendientes.length && {
          pendientes,
          aviso: `${pendientes.length} documentos no cupieron en esta respuesta. Pídelos en otra llamada, con su nombre, antes de dar totales.`,
        }),
        ...avisoCopias(copias),
        ...avisoSinTexto(sinTextoElegidos),
      };
    },
  });
}

const nombreColumna = z.string().trim().min(1).max(100);

/** Las tablas sin repetir: un documento que trae dos veces el mismo cuadro lo sumaba dos veces. */
function sinRepetir(tablas: TablaEnCeldas[]) {
  const vistas = new Set<string>();
  return tablas.filter((t) => {
    const clave = JSON.stringify([t.columnas, t.filas]);
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

/**
 * Los avisos del total: tablas que no entraron, columnas distintas (una hoja
 * de resumen y una de detalle se sumarían juntas) o hojas incompletas.
 */
function avisosTotal(calculadas: { columnas: string[]; resultado: ResultadoCalculo }[], conError: number) {
  const avisos: string[] = [];
  if (conError) avisos.push(`${conError} ${conError === 1 ? "tabla no entró" : "tablas no entraron"} en el total porque les falta una columna pedida: revisa su error.`);
  const formas = new Set(calculadas.map((c) => JSON.stringify(c.columnas.map(normalizarNombre))));
  if (formas.size > 1) avisos.push("Las tablas sumadas no tienen las mismas columnas. Revisa su título y página: si una resume a otra, el total las cuenta dos veces.");
  if (calculadas.some((c) => c.resultado.parcial)) avisos.push("Una de las hojas se recortó al extraer el texto: el total es parcial. Dilo en la respuesta.");
  return avisos;
}

/** Suma los resultados de cada tabla: filas, sumas de las columnas que todas tienen y grupos por valor. */
function totalDe(resultados: ResultadoCalculo[]) {
  const columnas = Object.keys(resultados[0]?.sumas ?? {}).filter((c) => resultados.every((r) => r.sumas && c in r.sumas));
  const grupos = new Map<string, { filas: number; sumas?: Record<string, number> }>();
  for (const g of resultados.flatMap((r) => r.grupos ?? [])) {
    const actual = grupos.get(g.valor);
    if (!actual) {
      grupos.set(g.valor, { filas: g.filas, ...(g.sumas && { sumas: { ...g.sumas } }) });
      continue;
    }
    actual.filas += g.filas;
    for (const [c, v] of Object.entries(g.sumas ?? {})) if (actual.sumas) actual.sumas[c] = (actual.sumas[c] ?? 0) + v;
  }
  return {
    tablas: resultados.length,
    filas: resultados.reduce((t, r) => t + r.filas, 0),
    ...(columnas.length && {
      sumas: Object.fromEntries(columnas.map((c) => [c, Math.round(resultados.reduce((t, r) => t + r.sumas![c].total, 0) * 1e6) / 1e6])),
    }),
    ...(grupos.size && { grupos: [...grupos].map(([valor, g]) => ({ valor, ...g })) }),
  };
}

/**
 * Cuenta, suma y agrupa en código las filas de las tablas que coinciden con
 * un encabezado, en un documento o en una serie. Hugo sumaba leyendo las
 * filas y se equivocaba en columnas largas.
 */
export function herramientaCalcularTablas(expediente: ExpedienteBuscable) {
  return tool({
    description:
      "Cuenta, suma o agrupa filas de tablas del expediente y devuelve el resultado calculado: úsala siempre para totales, conteos o promedios en vez de sumar tú. " +
      "Trabaja sobre las tablas que coinciden con encabezado en los documentos cuyo nombre contiene documentos (uno o una serie). " +
      "Filtra con filas (palabras en cualquier celda) o con donde (palabras en una columna, por ejemplo {columna: 'Nula', contiene: 'X'}). " +
      "Las columnas se nombran como en el encabezado de la tabla: si no las conoces, mira primero la tabla con leerTablasExpediente. " +
      "Trabaja sobre un cuadro a la vez: para saber qué filas de un cuadro están en otro, o descontarlas, usa cruzarTablasExpediente. Las celdas vacías suman 0 y las que no son número se reportan en noNumericas. Las filas de total o subtotal no se cuentan (van en filasDeTotal). " +
      "Con varias tablas, total trae la suma de todas: si trae avisosTotal, tenlos en cuenta antes de darlo. Si trae sinFilas, sigue avisoFilas.",
    inputSchema: z.object({
      documentos: z.string().trim().min(2).max(200).describe("Nombre del documento o la parte común de una serie, como sale en el inventario."),
      encabezado: z.string().trim().min(3).max(200).describe("Palabras de la tabla o de la pregunta que la presenta, como en leerTablasExpediente."),
      filas: z.string().trim().min(2).max(200).optional().describe("Solo las filas con estas palabras en alguna celda (por ejemplo 'SANTA ROSA')."),
      donde: z.array(z.object({ columna: nombreColumna, contiene: z.string().trim().min(1).max(100) })).max(4).optional()
        .describe("Solo las filas cuya celda en esa columna contiene esas palabras."),
      sumar: z.array(nombreColumna).max(6).optional().describe("Columnas a sumar."),
      agruparPor: nombreColumna.optional().describe("Columna para contar y sumar por cada valor (por ejemplo MUNICIPIO)."),
      listar: nombreColumna.optional().describe("Columna cuyos valores se listan de las filas contadas (por ejemplo Sede). Sin ella, la primera."),
    }),
    execute: async ({ documentos, encabezado, ...pedido }) => {
      const { elegidos, fuera, sinTexto: sinTextoElegidos, copias } = await documentosConTexto(expediente, documentos);
      if (!elegidos.length) {
        return sinTextoElegidos.length
          ? { documentos: [], ...avisoSinTexto(sinTextoElegidos) }
          : { documentos: [], aviso: "Ningún documento del expediente tiene ese nombre. Usa un nombre o una parte del nombre del inventario." };
      }
      const porDocumento: { documento: string; tablas: ({ pagina: number | null; titulo: string } & (ResultadoCalculo | { error: string; columnas: string[] }))[] }[] = [];
      const sinTablas: string[] = [];
      const sinFilas: string[] = [];
      const calculadas: { columnas: string[]; resultado: ResultadoCalculo }[] = [];
      let conError = 0;
      for (const { nombre, texto } of elegidos) {
        const tablas = sinRepetir(tablasEnCeldas(texto, encabezado));
        if (!tablas.length) {
          sinTablas.push(nombre);
          continue;
        }
        // Sin este aviso, con filas: "QUINCHIA" en la serie de encuestas cada
        // tabla daba 0 filas y el total 0: el municipio va en el nombre del archivo.
        if (pedido.filas && !tablas.some((t) => tieneFilasCon(t, pedido.filas!))) {
          sinFilas.push(nombre);
          continue;
        }
        porDocumento.push({
          documento: nombre,
          tablas: tablas.map((t) => {
            const r = calcularTabla(t, pedido);
            if ("error" in r) conError++;
            else calculadas.push({ columnas: t.columnas, resultado: r });
            return { pagina: t.pagina, titulo: t.titulo.slice(-200), ...r };
          }),
        });
      }
      const avisos = avisosTotal(calculadas, conError);
      return {
        documentos: porDocumento,
        ...(calculadas.length > 1 && { total: totalDe(calculadas.map((c) => c.resultado)) }),
        ...(avisos.length && { avisosTotal: avisos }),
        ...(sinFilas.length && { sinFilas, avisoFilas: avisoSinFilas(pedido.filas!, sinFilas) }),
        ...(sinTablas.length && { sinTablas, avisoTablas: "Estos documentos no tienen una tabla que coincida con el encabezado. Mira sus tablas con leerTablasExpediente." }),
        ...(fuera.length && { pendientes: fuera, aviso: `${fuera.length} documentos no entraron en el cálculo: pídelos en otra llamada antes de dar totales.` }),
        ...avisoCopias(copias),
        ...avisoSinTexto(sinTextoElegidos),
      };
    },
  });
}

/** De dónde sale un dato y cómo se cita: va en las instrucciones de cada chat. */
export const REGLA_FUENTES =
  "Un documento marcado como escrito por Hugo en el inventario (certificados, solicitudes de cotización, formatos) lo escribiste tú con datos de otros: no es la fuente de una cifra ni de un requisito. Busca el documento original y cita ese. Si no lo encuentras, di que el dato solo está en un documento tuyo y que falta el original. " +
  "Antes de decir que el expediente no trae algo o que algo no aplica (comunidades étnicas, un soporte, un dato), búscalo con buscarEnExpediente en este turno, también dentro de los cuadros y con otras palabras. El inventario, la evaluación y la memoria no bastan para negarlo. Si no lo buscaste, di que no lo has verificado. " +
  "Junto a cada dato del expediente escribe entre corchetes el nombre exacto y completo del archivo, con su extensión, y la página o la hoja, por ejemplo [Diagnóstico sedes.xlsx, hoja Conectividad]. Con ese nombre el equipo ve al final de tu respuesta los archivos citados y los abre. No cierres con una lista ni una frase de «Fuentes»: repetiría lo mismo.";

/** Cómo le dice el equipo a la solicitud de cotización, y qué se entrega cuando la piden. */
export const REGLA_COTIZACION =
  'Los "términos de referencia" para cotizar o para el estudio de mercado son la Solicitud de cotización, no los de la contratación. Si te los piden, los haces en este turno con dos archivos: la carta con generarDocumento y, con generarExcel, el cuadro que llena el proveedor. ' +
  "La carta va dirigida a [EMPRESA] y pide cotizar a nombre del proyecto, con su nombre e ID, no a nombre de una persona. Lleva el objeto, las especificaciones técnicas mínimas completas de la ficha vigente del expediente sin marcas, las cantidades por municipio o sede, el lugar de entrega con el sitio para el mapa, las condiciones (IVA y flete hasta cada sede discriminados, garantía, tiempo de entrega, vigencia mínima de doce meses, forma de pago) y los documentos que debe anexar (certificado de existencia y representación legal con no más de tres meses, RUT, ficha técnica con marca, modelo y fotos, propuesta firmada por el representante legal y el Excel diligenciado). La firma solo quien estructura el proyecto. En computadores suma licencia ofimática a perpetuidad, marcación láser, carga de contenidos del ministerio y de la secretaría y certificación de un ingeniero de sistemas. Si el ítem está en un acuerdo marco de Colombia Compra Eficiente, avisa que no puede pasar de ese precio. " +
  "El Excel, externo, lleva una hoja de cotización (ítem, especificación, unidad, cantidad, y en amarillo marca y modelo, valor unitario sin IVA y flete, con IVA y total por fórmula) y otra con las cantidades por sede. El estudio de mercado es otro Excel, interno: una columna por proveedor, el promedio por fórmula y el tope de Colombia Compra. " +
  "Solo si tu contexto dice que el proyecto tiene paquete en la carpeta Certificados, cierra con una frase: la versión que queda en el expediente la redacta esa carpeta, una por grupo de ítems y con su Excel para el proveedor. Igual entrega la copia de trabajo. Si no tiene paquete, no digas que saldrá de la carpeta.";

/** Cómo usan los agentes `cruzarTablasExpediente`: va en las instrucciones de cada chat. */
export const REGLA_CRUCE =
  "Antes de excluir, descontar, cruzar o comparar las filas de un cuadro con las de otro (las sedes de una donación contra las de un seguimiento), llama a cruzarTablasExpediente en este turno, aunque ya hayas leído los dos cuadros o el chat traiga un cruce anterior: no compares los nombres tú. " +
  "En tu respuesta di cuántas cruzaron y nombra todas las filas del cuadro más corto que no aparecen en el otro y las ambiguas, con sus cantidades. Que una fila no aparezca no dice nada de su estado: no la cuentes como si no cumpliera. " +
  "Dos filas de nombre parecido no son un registro duplicado: suelen ser dos sedes. Solo dilo si traen el mismo código que identifica la fila (el DANE de la sede), y para saberlo lee las dos. " +
  'Si una fila habla de "todas" las sedes o de varias, cuenta todas las posibles que trae parecidas, no solo la principal.';

const cuadro = (cual: string) =>
  z.object({
    documento: z.string().trim().min(2).max(200).describe(`Nombre del documento con ${cual}, como sale en el inventario.`),
    encabezado: z.string().trim().min(3).max(200).describe("Palabras de la tabla o de su título, como en leerTablasExpediente."),
    columnas: z.array(z.string().trim().min(1).max(100)).min(1).max(4)
      .describe("Todas las columnas que identifican la fila y están en los dos cuadros, de lo general a lo particular (por ejemplo Municipio, Institución, Sede). No quites ninguna: hay sedes con el mismo nombre en otra institución. La última es la que nombra la fila. Si los dos cuadros traen el código propio de cada fila (el DANE de la sede), usa solo esa columna: es más seguro que el nombre. Un código que se repite en varias filas es el de la institución y no sirve."),
    // Sin mínimo: DeepSeek manda "" cuando no quiere filtrar.
    filas: z.string().trim().max(200).optional().describe("Solo las filas con estas palabras en alguna celda. Sin él, el cuadro completo: no hace falta una llamada por municipio."),
  });

/** Empareja en código dos cuadros del expediente y dice qué filas del primero no están en el segundo. */
export function herramientaCruzarTablas(expediente: ExpedienteBuscable) {
  return tool({
    description:
      "Cruza dos cuadros del expediente por los nombres de sus filas: qué filas del cuadro a están en el cuadro b, cuáles son ambiguas porque coinciden con varias o comparten su candidata con otra fila de a, cuáles no aparecen (sinCoincidencia) y qué filas de b no aparecen en a (sinCoincidenciaEnA). " +
      "Como a va el cuadro más corto. " +
      "Reconoce nombres escritos distinto (tildes, IE, SE, Sede). Con mostrarDeB trae el dato de b de cada pareja y agrupa por la primera de esas columnas, y con sumarDeA suma columnas de a en cada grupo. " +
      "Si no conoces las columnas, míralas primero con leerTablasExpediente.",
    inputSchema: z.object({
      a: cuadro("las filas que se buscan"),
      b: cuadro("la lista contra la que se comparan").describe("Con el mismo número de columnas que a, en el mismo orden."),
      mostrarDeB: z.array(z.string().trim().min(1).max(100)).max(3).optional().describe("Columnas de b que interesan de cada pareja (por ejemplo Habitabilidad)."),
      sumarDeA: z.array(z.string().trim().min(1).max(100)).max(4).optional().describe("Columnas de a que se suman (por ejemplo Piezas)."),
    }),
    execute: async ({ a, b, mostrarDeB, sumarDeA }) => {
      const [ladoA, ladoB] = await Promise.all([a, b].map(async (lado) => {
        const { elegidos, fuera, sinTexto } = await documentosConTexto(expediente, lado.documento);
        // Por documento: en una serie, cada archivo puede nombrar distinto sus columnas.
        const cuadros = elegidos.map((e) => tablasDelCuadro(tablasEnCeldas(e.texto, lado.encabezado), lado.columnas));
        const tablas = sinRepetir(cuadros.flatMap((c) => c.tablas));
        return { excluidas: cuadros.flatMap((c) => c.excluidas), textos: elegidos.map((e) => e.texto), documentos: elegidos.map((e) => e.nombre), fuera, sinTexto, tablas: lado.filas ? tablas.map((t) => conFilas(t, lado.filas!)) : tablas };
      }));
      const vacio = [ladoA, ladoB].findIndex((l) => l.documentos.length === 0);
      if (vacio >= 0) {
        const lado = [ladoA, ladoB][vacio];
        return { cuadro: vacio === 0 ? "a" : "b", ...(lado.sinTexto.length ? avisoSinTexto(lado.sinTexto) : { error: "Ningún documento del expediente tiene ese nombre. Usa uno del inventario." }) };
      }
      const pendientes = [...ladoA.fuera, ...ladoB.fuera];
      const tablasExcluidas = [...ladoA.excluidas, ...ladoB.excluidas];
      const cruce = cruzarTablas(ladoA.tablas, ladoB.tablas, { columnasA: a.columnas, columnasB: b.columnas, mostrarDeB, sumarDeA });
      if ("error" in cruce) {
        // Con solo el error, Hugo se rendía y comparaba los nombres él.
        const lado = cruce.cuadro === "a" ? ladoA : cruce.cuadro === "b" ? ladoB : null;
        return {
          ...cruce,
          ...(lado && { encabezados: lado.textos.flatMap((t) => encabezadosDe(t).encabezados).slice(0, 8) }),
          siguiente: "El cruce no se hizo. Corrige el pedido con los nombres de columnas de encabezados y vuelve a llamar a cruzarTablasExpediente. No cruces los nombres tú.",
        };
      }
      return {
        documentosA: ladoA.documentos,
        documentosB: ladoB.documentos,
        ...cruce,
        ...(tablasExcluidas.length && {
          tablasExcluidas,
          avisoTablas: "Estas tablas del mismo documento no entraron: sus columnas solo se parecen a las pedidas. Si alguna es del cuadro, crúzala aparte con el nombre exacto de sus columnas.",
        }),
        ...(pendientes.length && { pendientes, aviso: "Estos documentos no entraron en el cruce: usa un nombre más preciso." }),
        ...avisoSinTexto([...ladoA.sinTexto, ...ladoB.sinTexto]),
      };
    },
  });
}

/** Buscar y calcular tablas sobre el mismo expediente. Los agentes de fase y el chat las comparten. */
export function herramientasBusquedaExpediente(expediente: ExpedienteBuscable, registrar?: (pasajes: Pasaje[]) => void) {
  return {
    buscarEnExpediente: herramientaBuscarEnExpediente(expediente, registrar),
    leerTablasExpediente: herramientaTablasExpediente(expediente),
    calcularTablasExpediente: herramientaCalcularTablas(expediente),
    cruzarTablasExpediente: herramientaCruzarTablas(expediente),
  };
}

/**
 * Las herramientas del expediente en el chat de proyecto. Ampliar lee de
 * Postgres solo el tramo pedido. Leer por nombre sirve para abrir un
 * documento del inventario o uno que no tenía texto.
 */
export function herramientasExpediente({ documentos, ...expediente }: ExpedienteBuscable & { documentos: readonly DocumentoConMetadatos[] }) {
  return {
    ...herramientasBusquedaExpediente(expediente),
    leerExpediente: tool({
      description: "Amplía una coincidencia de buscarEnExpediente. Usa el id de documento, la huella y desde del resultado. Si hay siguiente puedes continuar desde ahí.",
      inputSchema: z.object({
        documento: z.string(), huella: z.string(), desde: z.number().int().nonnegative(),
      }),
      execute: async ({ documento, huella, desde }) => {
        const version = expediente.buscables.find((v) => v.documento === documento);
        const lectura = version && version.huella === huella ? await expediente.leer(version, { desde, max: 12000 }) : null;
        if (!version || !lectura) return { aviso: "Documento ausente o modificado. Repite la búsqueda en el expediente" };
        return { documento, titulo: version.titulo, huella, ...lectura };
      },
    }),
    leerDocumentoExpediente: herramientaLeerDocumento(documentos),
  };
}
