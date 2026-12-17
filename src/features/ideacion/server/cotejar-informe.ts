import "server-only";
import { cifrasSinRespaldo, localizarCita, type Fragmento } from "@/lib/ai/herramientas/lectura-web";
import type { InformeInvestigacion } from "../schemas";

/**
 * Qué pasó con cada hallazgo en el cotejo. Sirve para medir la investigación:
 * un dato correcto que pierde su cita por un detalle de escritura cuenta igual
 * que uno inventado, y sin estos números no se distinguen.
 */
export type DiagnosticoCotejo = {
  hallazgos: number;
  /** Cita encontrada tal cual en el fragmento. */
  citaExacta: number;
  /** Cita encontrada solo sin mayúsculas, tildes ni comillas tipográficas. */
  citaFlexible: number;
  /** Con cita encontrada, pero con alguna cifra del dato que no está en ella. */
  cifrasSinRespaldo: number;
  /** Traía cita o evidencia que no coincide con lo leído: pierde la fuente. */
  citaNoEncontrada: number;
  /** Fuente nativa de Claude sin lectura: conserva la URL sin cotejo textual. */
  nativaSinLectura: number;
  /** Sin URL, o con una que no se consultó: pasa a «Sin confirmar». */
  sinUrl: number;
};

/** Coteja el texto, sin inferir que el dato se deduce de la cita. La página la fija el lector. */
export function cotejarInforme(
  informe: InformeInvestigacion,
  lecturas: Map<string, Fragmento[]>,
  nativas: Set<string>,
): { informe: InformeInvestigacion; diagnostico: DiagnosticoCotejo } {
  const diagnostico: DiagnosticoCotejo = {
    hallazgos: 0, citaExacta: 0, citaFlexible: 0, cifrasSinRespaldo: 0, citaNoEncontrada: 0, nativaSinLectura: 0, sinUrl: 0,
  };
  const secciones = informe.secciones.map((s) => ({
    ...s,
    hallazgos: s.hallazgos.map((h) => {
      diagnostico.hallazgos++;
      if (!h.url) {
        diagnostico.sinUrl++;
        return { ...h, evidencia: null, cita: null };
      }
      const fragmentos = lecturas.get(h.url);
      const encontrado = h.cita && h.evidencia && fragmentos && localizarCita(fragmentos, h.cita, h.evidencia);
      if (!encontrado) {
        const nativa = !h.evidencia && !fragmentos && nativas.has(h.url);
        diagnostico[nativa ? "nativaSinLectura" : "citaNoEncontrada"]++;
        return { ...h, evidencia: null, url: nativa ? h.url : null, cita: null };
      }
      diagnostico[encontrado.exacta ? "citaExacta" : "citaFlexible"]++;
      const cita = h.cita!.trim().replace(/\s+/g, " ");
      const faltantes = cifrasSinRespaldo(h.dato, cita, h.fecha);
      if (faltantes.length) diagnostico.cifrasSinRespaldo++;
      const notas = [
        encontrado.ocr && "Transcripción OCR, revisar el original.",
        faltantes.length && `La cifra ${faltantes.join(", ")} no aparece en el fragmento citado.`,
      ].filter(Boolean);
      const url = new URL(h.url);
      if (encontrado.pagina) url.hash = `page=${encontrado.pagina}`;
      return { ...h, dato: notas.length ? `${h.dato.trim()} (${notas.join(" ")})` : h.dato, url: url.href, cita };
    }),
  }));
  return { informe: { ...informe, secciones }, diagnostico };
}
