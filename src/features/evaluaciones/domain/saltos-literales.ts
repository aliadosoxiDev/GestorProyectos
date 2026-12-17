import type { SalidaEvaluador } from "../schemas";

/**
 * Algunos modelos locales escapan dos veces los saltos de línea dentro del
 * JSON de la salida estructurada, y el texto llega con `\n` literales en vez
 * de saltos. Un texto del agente nunca lleva esas secuencias a propósito.
 */
export function corregirSaltosLiterales(texto: string): string {
  return texto.replace(/\\r\\n|\\n/g, "\n").replace(/\\t/g, "\t");
}

/** Aplica `corregirSaltosLiterales` a todo el texto libre de la salida del evaluador. */
export function corregirSalidaEvaluador(salida: SalidaEvaluador): SalidaEvaluador {
  return {
    ...salida,
    resumen: corregirSaltosLiterales(salida.resumen),
    riesgos: salida.riesgos.map((r) => ({ ...r, descripcion: corregirSaltosLiterales(r.descripcion) })),
    resultados: salida.resultados.map((r) => ({
      ...r,
      justificacion: corregirSaltosLiterales(r.justificacion),
      comprobaciones: r.comprobaciones.map((c) => ({ ...c, evidencia: corregirSaltosLiterales(c.evidencia) })),
      accionRequerida: r.accionRequerida === null ? null : corregirSaltosLiterales(r.accionRequerida),
    })),
    cartaSolicitud: salida.cartaSolicitud === null ? null : corregirSaltosLiterales(salida.cartaSolicitud),
  };
}
