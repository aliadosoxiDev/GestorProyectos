import { normalizarNombre } from "./organizar-expediente";

/** Las herramientas que leen el expediente del proyecto. */
export const HERRAMIENTAS_EXPEDIENTE: ReadonlySet<string> = new Set([
  "buscarEnExpediente",
  "leerExpediente",
  "leerDocumentoExpediente",
  "leerTablasExpediente",
  "calcularTablasExpediente",
]);

/** Lo que se agrega a una respuesta que cita documentos del expediente sin haberlos consultado en el turno. */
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
  const plano = normalizarNombre(texto);
  return documentos.filter((d) => {
    const nombre = normalizarNombre(sinExtension(d));
    if (nombre.length < 3) return false;
    const entreCorchetes = citas.some((c) => c === nombre || c.includes(nombre) || (c.length >= 8 && nombre.includes(c)));
    const completo = sinExtension(d) !== d && d.length >= 8 && plano.includes(normalizarNombre(d));
    return entreCorchetes || completo;
  });
}

/**
 * El aviso que lleva una respuesta que cita documentos del expediente sin que
 * Hugo haya usado en el turno ninguna herramienta del expediente, o null.
 * Consultar solo la biblioteca no cuenta como leer el expediente.
 */
export function avisoSinConsulta(texto: string, herramientas: readonly string[], documentos: readonly string[]): string | null {
  if (herramientas.some((h) => HERRAMIENTAS_EXPEDIENTE.has(h))) return null;
  return documentosCitados(texto, documentos).length > 0 ? AVISO_SIN_CONSULTA : null;
}
