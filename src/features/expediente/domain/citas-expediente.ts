import { normalizarNombre } from "./organizar-expediente";

/** Las herramientas que leen el expediente del proyecto. */
export const HERRAMIENTAS_EXPEDIENTE: ReadonlySet<string> = new Set([
  "buscarEnExpediente",
  "leerExpediente",
  "leerDocumentoExpediente",
  "leerTablasExpediente",
  "calcularTablasExpediente",
  "cruzarTablasExpediente",
  "ejecutarCodigo",
  "leerCronograma",
  "cambiarCronograma",
]);

/** El aviso de antes, que no nombraba los documentos. Sigue en mensajes guardados: `separarAvisoSinConsulta` lo reconoce. */
export const AVISO_SIN_CONSULTA =
  "Respondí con el inventario del expediente, sin abrir los documentos en este turno. Si necesitas una cifra o un dato exacto, pídeme que lo verifique en el documento.";

const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{1,5}$/i, "");

/**
 * Los documentos del expediente que el texto cita: entre corchetes, con o sin
 * extensión, tildes ni mayúsculas, o por su nombre completo con la extensión.
 * Hugo solo ve el inventario: si cita un documento sin haber consultado el
 * expediente en el turno, la cifra no salió de ahí. En diciembre de 2026 dio
 * la matrícula de la matriz de 4 perfiles con pestaña y filas, sin haberla
 * abierto, y era otra.
 */
export function documentosCitados(texto: string, documentos: readonly string[]): string[] {
  const citas = [...texto.matchAll(/\[([^\]\n]{3,300})\]/g)].map((m) => normalizarNombre(sinExtension(m[1].trim())));
  const plano = ` ${normalizarNombre(texto)} `;
  const nombres = documentos.map((d) => ({ d, corto: normalizarNombre(sinExtension(d)), completo: normalizarNombre(d) })).filter((n) => n.corto.length >= 3);
  const citados = new Set<string>();
  for (const cita of citas) {
    // El nombre exacto manda: "Oferta.xlsx" no cita además a "Oferta (2).xlsx".
    const exactos = nombres.filter((n) => n.corto === cita || n.completo === cita);
    const dentro = nombres.filter((n) => cita.includes(n.corto));
    const elegidos = exactos.length
      ? exactos
      : dentro.length
        ? dentro.filter((n) => !dentro.some((o) => o.corto !== n.corto && o.corto.includes(n.corto) && !cita.replaceAll(o.corto, "|").includes(n.corto)))
        : nombres.filter((n) => cita.length >= 8 && n.corto.includes(cita));
    for (const { d } of elegidos) citados.add(d);
  }
  for (const { d, completo } of nombres) {
    if (sinExtension(d) !== d && d.length >= 8 && plano.includes(` ${completo} `)) citados.add(d);
  }
  return documentos.filter((d) => citados.has(d));
}

/** Letras desde las que un nombre sin extensión se reconoce fuera de corchetes: uno corto ("Presupuesto") es una palabra cualquiera. */
const MIN_NOMBRE_SUELTO = 15;

/**
 * Los documentos que van como fuentes al pie de una respuesta. Es más
 * estricta que `documentosCitados`: una cita parcial solo vale si apunta a un
 * documento, y un nombre dentro de otro más largo no cuenta. Un archivo de
 * Drive también se reconoce sin su carpeta, si ningún otro se llama igual.
 */
export function fuentesCitadas<D extends { nombre: string }>(texto: string, documentos: readonly D[]): D[] {
  const claves = documentos.map((doc) => {
    const nombres = [...new Set([doc.nombre, doc.nombre.split("/").at(-1)!])];
    return { doc, completos: nombres.map(normalizarNombre), cortos: nombres.map((n) => normalizarNombre(sinExtension(n))) };
  });
  const corchetes = [...texto.matchAll(/\[([^\]\n]{3,300})\]/g)].map((m) => ` ${normalizarNombre(m[1])} `);
  let plano = ` ${normalizarNombre(texto)} `;
  const citados = new Set<D>();

  // Del nombre más largo al más corto, quitando cada uno: "Sedes.xlsx" no está citado porque lo esté "Anexo Sedes.xlsx".
  const nombres = new Map<string, { docs: Set<D>; suelto: boolean }>();
  for (const { doc, completos, cortos } of claves) {
    for (const [lista, conExtension] of [[completos, true], [cortos, false]] as const) {
      for (const n of lista) {
        if (n.length < 3) continue;
        const entrada = nombres.get(n) ?? { docs: new Set<D>(), suelto: false };
        entrada.docs.add(doc);
        entrada.suelto ||= (conExtension && n.length >= 8) || n.length >= MIN_NOMBRE_SUELTO;
        nombres.set(n, entrada);
      }
    }
  }
  for (const [nombre, { docs, suelto }] of [...nombres].sort((a, b) => b[0].length - a[0].length)) {
    const buscado = ` ${nombre} `;
    const enCorchetes = corchetes.some((c) => c.includes(buscado));
    const enTexto = suelto && plano.includes(buscado);
    if (!enCorchetes && !enTexto) continue;
    for (let i = 0; i < corchetes.length; i++) corchetes[i] = corchetes[i].replaceAll(buscado, " | ");
    plano = plano.replaceAll(buscado, " | ");
    // Dos archivos con el mismo nombre en carpetas distintas: no se sabe cuál es.
    if (docs.size === 1) for (const d of docs) citados.add(d);
  }

  // Lo que quedó entre corchetes sin reconocer: una parte del nombre.
  for (const c of corchetes) {
    const parte = c.trim();
    if (c.includes("|") || parte.length < 8) continue;
    const candidatos = claves.filter(({ completos }) => completos.some((n) => ` ${n} `.includes(c)));
    if (candidatos.length === 1) citados.add(candidatos[0].doc);
  }
  return documentos.filter((d) => citados.has(d));
}

/** Una llamada a herramienta con lo que devolvió, como la deja el AI SDK. */
type Llamada = { toolName: string; output?: unknown };

/** Campos de las salidas de las herramientas del expediente que nombran un documento leído. */
const CAMPOS_DOCUMENTO = new Set(["titulo", "documento", "igualA"]);
/** Listas de nombres de documentos que la herramienta sí recorrió (no tenían la tabla o la fila). */
const LISTAS_LEIDAS = new Set(["sinTablas", "sinFilas"]);

/** Los nombres de documento que aparecen en la salida de una herramienta, sin los pendientes ni los sin texto. */
function nombresEnSalida(valor: unknown, clave = "", nombres = new Set<string>()): Set<string> {
  if (typeof valor === "string") {
    if (CAMPOS_DOCUMENTO.has(clave) || LISTAS_LEIDAS.has(clave)) nombres.add(normalizarNombre(sinExtension(valor)));
  } else if (Array.isArray(valor)) {
    for (const v of valor) nombresEnSalida(v, clave, nombres);
  } else if (valor && typeof valor === "object") {
    for (const [k, v] of Object.entries(valor)) nombresEnSalida(v, k, nombres);
  }
  return nombres;
}

/** Los documentos del expediente que alguna herramienta del expediente devolvió en el turno. */
export function documentosConsultados(llamadas: readonly Llamada[], documentos: readonly string[]): string[] {
  const vistos = new Set<string>();
  for (const l of llamadas) if (HERRAMIENTAS_EXPEDIENTE.has(l.toolName)) nombresEnSalida(l.output, "", vistos);
  return documentos.filter((d) => vistos.has(normalizarNombre(sinExtension(d))));
}

/**
 * El archivo que devolvió la consulta de precios del acuerdo marco. El equipo
 * suele tener el mismo catálogo en el expediente: citarlo está respaldado.
 */
function catalogosConsultados(llamadas: readonly Llamada[]): Set<string> {
  return new Set(
    llamadas.flatMap(({ toolName, output }) => {
      const url = toolName === "consultar_acuerdo_marco" && output && typeof output === "object" && "url" in output ? output.url : null;
      return typeof url === "string" ? [normalizarNombre(url.split("/").at(-1)!)] : [];
    }),
  );
}

/**
 * Los documentos que la respuesta cita y que ninguna herramienta del
 * expediente devolvió en el turno, sin contar los `conocidos` (los que ya
 * respaldan el perfil o el dictamen que Hugo tiene a la vista). Consultar un
 * documento no respalda la cita de otro.
 */
export function documentosSinRespaldo(
  texto: string,
  llamadas: readonly Llamada[],
  documentos: readonly string[],
  conocidos: readonly string[] = [],
): string[] {
  const vistos = new Set<string>(conocidos.map((d) => normalizarNombre(sinExtension(d))));
  for (const l of llamadas) if (HERRAMIENTAS_EXPEDIENTE.has(l.toolName)) nombresEnSalida(l.output, "", vistos);
  const catalogos = catalogosConsultados(llamadas);
  return documentosCitados(texto, documentos).filter(
    (d) => !vistos.has(normalizarNombre(sinExtension(d))) && !catalogos.has(normalizarNombre(d.split("/").at(-1)!)),
  );
}

/** Lo que se le hace decir a un documento, además de cifras. */
const VERBOS_DE_CITA =
  /\b(?:seg[uú]n|dicen?|dice que|certifican?|acreditan?|indican?|señalan?|confirman?|establecen?|reportan?|muestran?|traen?|consta|constan|aprueban?|exigen?|incluyen?|describen?|demuestran?|respaldan?|sale de|salen de)(?![\p{L}])/iu;

/** Las líneas del texto que nombran el documento. */
const lineasQueCitan = (texto: string, documento: string, documentos: readonly string[]) =>
  texto.split("\n").filter((l) => documentosCitados(l, documentos).includes(documento));

/** Si la línea lo cita entre corchetes. */
const entreCorchetes = (linea: string, documento: string, documentos: readonly string[]) =>
  documentosCitados([...linea.matchAll(/\[[^\]\n]{3,300}\]/g)].map((m) => m[0]).join(" "), documentos).includes(documento);

/** La línea sin los nombres de los documentos, las llamadas a fuentes ni el número de la lista. */
function sinNombres(linea: string, documentos: readonly string[]): string {
  // Los más largos primero, para no dejar pedazos de un nombre que contiene a otro.
  const nombres = [...documentos].sort((a, b) => b.length - a.length);
  return nombres.reduce((t, n) => t.replaceAll(n, " ").replaceAll(sinExtension(n), " "), linea).replace(/\[\d{1,2}\]/g, " ").replace(/^\s*\d+[.)]\s/, " ");
}

/**
 * Si el texto pone algo en boca del documento: lo cita entre corchetes, o la
 * línea que lo nombra trae una cifra o dice qué trae. Nombrar un archivo ("la
 * fuente debe citar X.pdf") no afirma nada de él.
 */
function atribuyeAlgo(texto: string, documento: string, documentos: readonly string[]): boolean {
  const lineas = lineasQueCitan(texto, documento, documentos);
  // El nombre está partido entre líneas: no se sabe, y es mejor avisar.
  if (!lineas.length) return true;
  return lineas.some((linea) => {
    if (entreCorchetes(linea, documento, documentos)) return true;
    const resto = sinNombres(linea, documentos);
    return /\d/.test(resto) || VERBOS_DE_CITA.test(resto);
  });
}

/** Fechas y códigos de requisito ("24 de diciembre", "24/12", "OXIR-12A"): ubican, no son cifras del documento. */
const FECHAS_Y_CODIGOS =
  /\b\d{1,2} de (?:ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\p{L}*\.?(?: (?:de|del) \d{4})?|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\b\p{Lu}{1,6}-\d+\p{Lu}?\b/giu;

/** Un número como se escribe, con sus separadores. */
const CIFRA = /\d+(?:[.,]\d+)*/g;

/** Los números de un texto, sin separadores de miles ni ceros a la izquierda, para compararlos. */
const numerosDe = (texto: string) =>
  [...texto.matchAll(CIFRA)].map(([n]) => n.replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", ".").replace(/^0+(?=\d)/, ""));

/**
 * Lo que Hugo leyó de segunda mano: textos del gestor que nombran documentos
 * del expediente con lo que se tomó de ellos.
 */
type SegundaMano = {
  /** Cada línea del contexto sobre la evaluación, el presupuesto, el documento técnico y el modelo MGA. Sin el inventario ni la memoria. */
  contexto: readonly string[];
  /** Lo que devolvió este turno el detalle de la evaluación, un texto por requisito. */
  consultado: readonly string[];
};

/** Un texto por requisito de cada `leerRequisitos` del turno: justificación, soportes y evidencia. */
function requisitosConsultados(llamadas: readonly Llamada[]): string[] {
  return llamadas.flatMap(({ toolName, output }) => {
    if (toolName !== "leerRequisitos" || !output || typeof output !== "object" || !("requisitos" in output)) return [];
    return Array.isArray(output.requisitos) ? output.requisitos.map((r) => JSON.stringify(r)) : [];
  });
}

/**
 * Si todo lo que la respuesta le atribuye al documento ya estaba, con ese
 * documento al lado, en algo que Hugo leyó. Las cifras deben estar en un texto
 * que lo nombre: que el documento aparezca no respalda una cifra cualquiera.
 * Sin cifras que cotejar solo vale lo que consultó en el turno, o decir algo
 * del archivo sin atribuirle contenido ("entró X después de la evaluación").
 */
function respaldadoDeSegundaMano(texto: string, documento: string, documentos: readonly string[], { contexto, consultado }: SegundaMano): boolean {
  const nombre = ` ${normalizarNombre(documento)} `;
  const loNombra = (t: string) => ` ${normalizarNombre(t)} `.includes(nombre);
  const enConsulta = consultado.filter(loNombra);
  const queLoNombran = [...enConsulta, ...contexto.filter(loNombra)];
  const lineas = lineasQueCitan(texto, documento, documentos);
  if (!queLoNombran.length || !lineas.length) return false;
  const junto = new Set(queLoNombran.flatMap((t) => numerosDe(sinNombres(t, documentos))));
  const todos = new Set([...consultado, ...contexto].flatMap(numerosDe));
  return lineas.every((linea) => {
    const resto = sinNombres(linea, documentos);
    if (!numerosDe(resto).every((n) => todos.has(n))) return false;
    const cifras = numerosDe(resto.replace(FECHAS_Y_CODIGOS, " "));
    if (cifras.length) return cifras.every((n) => junto.has(n));
    return enConsulta.length > 0 || (!entreCorchetes(linea, documento, documentos) && !VERBOS_DE_CITA.test(resto));
  });
}

/**
 * El aviso que lleva una respuesta que cita documentos del expediente que no
 * consultó en el turno, o null. Consultar solo la biblioteca no cuenta como
 * leer el expediente. Nombra los que citó sin abrir, para no poner en duda lo
 * que sí salió de una herramienta, como una cotización. Tampoco avisa de lo que
 * ya venía de ese documento en `segundaMano`.
 */
export function avisoSinConsulta(
  texto: string,
  llamadas: readonly Llamada[],
  documentos: readonly string[],
  conocidos: readonly string[] = [],
  contexto: readonly string[] = [],
): string | null {
  const segundaMano = { contexto, consultado: requisitosConsultados(llamadas) };
  const sinRespaldo = documentosSinRespaldo(texto, llamadas, documentos, conocidos).filter(
    (d) => atribuyeAlgo(texto, d, documentos) && !respaldadoDeSegundaMano(texto, d, documentos, segundaMano),
  );
  if (!sinRespaldo.length) return null;
  return `${INICIO_AVISO_PARCIAL} ${sinRespaldo.join(", ")}. Si necesitas una cifra exacta de ahí, pídeme que la verifique en el documento.`;
}

/** Cómo empieza el aviso. */
const INICIO_AVISO_PARCIAL = "Cité sin abrirlos en este turno:";

/** Desde cuántos dígitos enteros se revisa una cifra: deja fuera años, páginas y conteos cortos. */
const MIN_DIGITOS = 5;

/** Herramientas que devuelven las cifras que Hugo les dio: usarlas no es haberlas leído. */
const REPITEN_LO_RECIBIDO: ReadonlySet<string> = new Set(["calcular", "comparar_precios"]);

/** Cómo empieza el aviso de cifras recordadas. */
const INICIO_AVISO_MEMORIA = "De la memoria del proyecto, sin verificar en este turno:";

/** La parte entera de una cifra escrita, para compararla sin los centavos. */
const entero = (cifra: string) => numerosDe(cifra)[0].split(".")[0];

/**
 * Un mensaje anterior de Hugo sin las cifras que su propio aviso marcó como
 * recordadas. Haberlas dicho no las verificó: sin quitarlas, al repetirlas en
 * el turno siguiente parecerían leídas y perderían el aviso.
 */
export function sinCifrasAvisadas(mensaje: string): string {
  const avisos = mensaje.split("\n\n").filter((p) => p.startsWith(INICIO_AVISO_MEMORIA));
  const avisadas = new Set(avisos.flatMap((a) => [...a.matchAll(CIFRA)].map(([n]) => entero(n))));
  return avisadas.size ? mensaje.replace(CIFRA, (n) => (avisadas.has(entero(n)) ? " " : n)) : mensaje;
}

/**
 * El aviso que lleva una respuesta con cifras que Hugo solo recuerda: están en
 * la memoria del proyecto y en nada de lo que leyó para contestar (`leido`, que
 * es el contexto y el chat, ni lo que devolvieron las herramientas). Null si no hay.
 * Se compara la parte entera, porque la memoria suele quitar los centavos.
 */
export function avisoCifrasDeMemoria(texto: string, memoria: string, leido: readonly string[], llamadas: readonly Llamada[] = []): string | null {
  const recordadas = new Set([...memoria.matchAll(CIFRA)].map(([n]) => entero(n)).filter((n) => n.length >= MIN_DIGITOS));
  const enTexto = new Map<string, string>();
  for (const [cifra] of texto.matchAll(CIFRA)) {
    const n = entero(cifra);
    if (recordadas.has(n) && !enTexto.has(n)) enTexto.set(n, cifra);
  }
  if (!enTexto.size) return null;
  const devuelto = llamadas.filter((l) => !REPITEN_LO_RECIBIDO.has(l.toolName)).map((l) => JSON.stringify(l.output ?? ""));
  for (const t of [...leido, ...devuelto]) for (const [n] of t.matchAll(CIFRA)) enTexto.delete(entero(n));
  if (!enTexto.size) return null;
  return `${INICIO_AVISO_MEMORIA} ${[...enTexto.values()].join(" y ")}. Si vas a usar ${enTexto.size === 1 ? "esa cifra" : "esas cifras"}, pídeme que la${enTexto.size === 1 ? "" : "s"} busque en el expediente.`;
}

/** La respuesta sin los avisos que le agrega el código y cuáles llevaba, para medirla. */
export function separarAvisoSinConsulta(texto: string): { respuesta: string; conAviso: boolean; conAvisoMemoria: boolean } {
  const citas = Math.max(texto.lastIndexOf(`\n\n${AVISO_SIN_CONSULTA}`), texto.lastIndexOf(`\n\n${INICIO_AVISO_PARCIAL}`));
  const memoria = texto.lastIndexOf(`\n\n${INICIO_AVISO_MEMORIA}`);
  const cortes = [citas, memoria].filter((i) => i >= 0);
  return { respuesta: cortes.length ? texto.slice(0, Math.min(...cortes)) : texto, conAviso: citas >= 0, conAvisoMemoria: memoria >= 0 };
}
