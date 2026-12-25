/** Lo que cierra una respuesta que la persona detuvo. */
export const AVISO_DETENIDA = "Detuviste esta respuesta.";

/** Id del mensaje que queda en lugar de la respuesta a una pregunta cuando la persona la detiene. */
export const idDetenida = (preguntaId: string) => `detenida-${preguntaId}`;
