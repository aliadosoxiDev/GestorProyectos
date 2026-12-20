/**
 * Desde este largo, lo que Hugo escribe antes de llamar a una herramienta es
 * respuesta y no un anuncio ("voy a buscar en el manual"). Un anuncio cabe en
 * una o dos frases. Una respuesta con hallazgos y fuentes pasa de largo.
 */
export const LARGO_MINIMO_RESPUESTA = 280;

/**
 * Arma la respuesta al equipo a medida que llega el texto de un turno con
 * herramientas. Los anuncios cortos antes de una herramienta se descartan.
 * Un texto largo se conserva aunque después venga una herramienta: el modelo
 * a veces contesta y luego verifica algo, y lo que escribe al final es solo
 * una nota (docs/incidentes/2026-12-respuesta-descartada-por-herramienta-final.md).
 */
export function respuestaDelTurno() {
  const guardados: string[] = [];
  let actual = "";
  const texto = () => [...guardados, actual.trim()].filter(Boolean).join("\n\n");
  return {
    /** Suma un fragmento de texto y devuelve la respuesta acumulada. */
    escribir(fragmento: string) {
      actual += fragmento;
      return texto();
    },
    /** Llegó una herramienta: el texto en curso se guarda si es respuesta o se descarta si es un anuncio. */
    herramienta() {
      const escrito = actual.trim();
      if (escrito.length >= LARGO_MINIMO_RESPUESTA) guardados.push(escrito);
      actual = "";
      return texto();
    },
    texto,
  };
}
