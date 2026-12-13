/**
 * Dictado por voz con la Web Speech API del navegador (Chrome, Edge, Safari).
 * Firefox no la trae: ahí `dictadoDisponible()` es false y no se ofrece.
 *
 * Los tipos no vienen en `lib.dom`, por eso se declaran aquí los mínimos.
 */

type ResultadoVoz = { isFinal: boolean; 0: { transcript: string } };
type EventoResultado = { results: ArrayLike<ResultadoVoz> };
type EventoError = { error: string };

type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: EventoResultado) => void) | null;
  onerror: ((e: EventoError) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type ConstructorReconocedor = new () => Reconocedor;

const constructorReconocedor = (): ConstructorReconocedor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: ConstructorReconocedor;
    webkitSpeechRecognition?: ConstructorReconocedor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export const dictadoDisponible = () => constructorReconocedor() !== null;

/** Error con un mensaje para mostrar a quien dicta. */
export class ErrorDictado extends Error {}

const MENSAJES: Record<string, string> = {
  "not-allowed": "Permite el micrófono en el navegador para dictar",
  "service-not-allowed": "El navegador no permite dictar en esta página",
  "audio-capture": "No se encontró un micrófono",
  network: "Sin conexión para transcribir el dictado",
};

/**
 * Escucha hasta que `signal` se aborte o el navegador corte por silencio, y
 * devuelve todo lo dictado. `onParcial` recibe el texto acumulado mientras se
 * habla, con lo que aún no es definitivo al final.
 */
export function dictar({
  idioma,
  signal,
  onParcial,
}: {
  idioma: string;
  signal: AbortSignal;
  onParcial?: (texto: string) => void;
}): Promise<string> {
  const Reconocedor = constructorReconocedor();
  if (!Reconocedor) return Promise.reject(new ErrorDictado("Este navegador no permite dictar"));

  return new Promise((resolve, reject) => {
    const rec = new Reconocedor();
    rec.lang = idioma;
    rec.continuous = true;
    rec.interimResults = true;

    let definitivo = "";
    let provisional = "";
    let fallo: ErrorDictado | null = null;

    rec.onresult = (e) => {
      definitivo = "";
      provisional = "";
      for (let i = 0; i < e.results.length; i += 1) {
        const r = e.results[i];
        if (r.isFinal) definitivo += r[0].transcript;
        else provisional += r[0].transcript;
      }
      onParcial?.(limpiar(definitivo + provisional));
    };
    rec.onerror = (e) => {
      // Silencio o corte propio no son errores: se devuelve lo que haya.
      const mensaje = MENSAJES[e.error];
      if (mensaje) fallo = new ErrorDictado(mensaje);
    };
    rec.onend = () => {
      signal.removeEventListener("abort", detener);
      if (fallo) reject(fallo);
      // Si se detuvo antes de que el navegador cerrara la frase, vale lo provisional.
      else resolve(limpiar(definitivo || provisional));
    };

    const detener = () => rec.stop();
    if (signal.aborted) {
      resolve("");
      return;
    }
    signal.addEventListener("abort", detener, { once: true });
    try {
      rec.start();
    } catch {
      signal.removeEventListener("abort", detener);
      reject(new ErrorDictado("No se pudo iniciar el dictado"));
    }
  });
}

const limpiar = (texto: string) => texto.replace(/\s+/g, " ").trim();
