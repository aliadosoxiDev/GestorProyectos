import "server-only";
import { localizarCita, type Fragmento } from "@/lib/ai/lectura-web";
import type { InformeInvestigacion } from "../schemas";

/** Coteja el texto, sin inferir que el dato se deduce de la cita. La página la fija el lector. */
export function cotejarInforme(
  informe: InformeInvestigacion,
  lecturas: Map<string, Fragmento[]>,
  nativas: Set<string>,
): InformeInvestigacion {
  return {
    ...informe,
    secciones: informe.secciones.map((s) => ({
      ...s,
      hallazgos: s.hallazgos.map((h) => {
        if (!h.url) return { ...h, cita: null };
        const fragmentos = lecturas.get(h.url);
        const encontrado = h.cita && fragmentos && localizarCita(fragmentos, h.cita);
        if (!encontrado) {
          return { ...h, url: !fragmentos && nativas.has(h.url) ? h.url : null, cita: null };
        }
        const url = new URL(h.url);
        if (encontrado.pagina) url.hash = `page=${encontrado.pagina}`;
        return { ...h, dato: encontrado.ocr ? h.dato + " (Transcripción OCR, revisar el original)" : h.dato, url: url.href, cita: h.cita?.trim().replace(/\s+/g, " ") ?? null };
      }),
    })),
  };
}
