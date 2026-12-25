import { NonRetriableError } from "inngest";

/** Cada cuánto un paso mira si su corrida se detuvo. */
const INTERVALO_MS = 5_000;

const detenida = () => new NonRetriableError("La corrida ya no está en proceso: se detuvo o se dio por vencida.");

/**
 * Corre el trabajo de un paso y lo corta si su corrida deja de estar en
 * proceso. `cancelOn` de Inngest no interrumpe el paso que ya empezó: sin esto
 * el modelo seguiría trabajando, y cobrando, hasta terminarlo. Pásale la
 * señal a cada llamada al modelo. Si una consulta falla, el trabajo sigue.
 */
export async function conDetencion<T>(
  sigueEnProceso: () => Promise<boolean>,
  trabajo: (abortSignal: AbortSignal) => Promise<T>,
  intervaloMs = INTERVALO_MS,
): Promise<T> {
  if (!(await sigueEnProceso())) throw detenida();
  const corte = new AbortController();
  const reloj = setInterval(() => {
    sigueEnProceso()
      .then((sigue) => {
        if (!sigue) corte.abort();
      })
      .catch((err) => console.warn("conDetencion: no se pudo revisar si detuvieron la corrida:", err));
  }, intervaloMs);
  try {
    return await trabajo(corte.signal);
  } catch (err) {
    throw corte.signal.aborted ? detenida() : err;
  } finally {
    clearInterval(reloj);
  }
}
