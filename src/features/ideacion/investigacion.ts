import type { InformeInvestigacion } from "./schemas";

/** URL comparable: sin fragmento ni barra final, con el dominio en minúscula. */
export function claveUrl(texto: string): string | null {
  try {
    const url = new URL(texto.trim());
    url.hash = "";
    return url.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

/**
 * Deja en el informe solo las URL que el investigador de verdad consultó. Un
 * hallazgo que cita otra (inventada o de memoria) pierde la fuente, así el
 * ideador lo trata como dato sin fuente. Devuelve cuántos la perdieron.
 */
export function depurarFuentes(
  informe: InformeInvestigacion,
  consultadas: Iterable<string>,
): { informe: InformeInvestigacion; sinVerificar: number } {
  const validas = new Set([...consultadas].map(claveUrl).filter((u) => u !== null));
  let sinVerificar = 0;
  const secciones = informe.secciones.map((s) => ({
    ...s,
    hallazgos: s.hallazgos.map((h) => {
      const clave = h.url ? claveUrl(h.url) : null;
      if (!h.url || (clave && validas.has(clave))) return h;
      sinVerificar++;
      return { ...h, url: null };
    }),
  }));
  return { informe: { ...informe, secciones }, sinVerificar };
}

/** Para comparar vacíos repetidos: sin mayúsculas, espacios dobles ni punto final. */
const normalizar = (t: string) => t.trim().replace(/\s+/g, " ").replace(/\.$/, "").toLowerCase();

/**
 * El informe en Markdown, como lo leen el ideador, el validador y la persona.
 * Un hallazgo sin URL no es un hallazgo: el modelo lo escribió de memoria o
 * es algo que no encontró. Va con los vacíos, sin repetidos.
 * Cadena vacía si no encontró nada ni declaró vacíos.
 */
export function textoInforme({ secciones, vacios }: InformeInvestigacion): string {
  const bloques: string[] = [];
  const sinConfirmar = new Map<string, string>();
  const anotar = (texto: string) => {
    const clave = normalizar(texto);
    if (clave && !sinConfirmar.has(clave)) sinConfirmar.set(clave, texto.trim());
  };

  for (const s of secciones) {
    const lineas: string[] = [];
    for (const h of s.hallazgos) {
      if (!h.url) {
        anotar(h.dato);
        continue;
      }
      lineas.push(`- ${h.dato.trim()} Fuente: ${h.url}${h.fecha ? ` (${h.fecha})` : ""}`);
    }
    if (lineas.length > 0) bloques.push(`## ${s.tema.trim()}\n${lineas.join("\n")}`);
  }
  vacios.forEach(anotar);
  if (sinConfirmar.size > 0) bloques.push(`## Sin confirmar\n${[...sinConfirmar.values()].map((v) => `- ${v}`).join("\n")}`);
  return bloques.join("\n\n");
}
