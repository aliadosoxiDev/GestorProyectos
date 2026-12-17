import type { HallazgoHilo, TrabajoMensaje } from "@/db/schema";
import { claveUrl } from "@/lib/url";
import { fraseVacia } from "./forma";

/** Hallazgos que se guardan por respuesta: lo demás va en el texto. */
export const MAX_HALLAZGOS = 8;

/** Título de la sección del informe con lo que Hugo encontró conversando. */
export const SECCION_HALLAZGOS_HILO = "## Encontrado al conversar con el equipo";

const texto = (valor: unknown): string | null => (typeof valor === "string" && valor.trim() ? valor.trim() : null);
const campo = (objeto: unknown, clave: string): unknown =>
  objeto && typeof objeto === "object" ? (objeto as Record<string, unknown>)[clave] : undefined;

/**
 * Deja solo los hallazgos que citan una página que Hugo de verdad consultó en
 * ese turno, con un dato real y sin repetir. Un dato con otra URL lo escribió
 * de memoria o la inventó: no entra al informe.
 */
export function depurarHallazgos(hallazgos: unknown, paginas: TrabajoMensaje["paginas"]): HallazgoHilo[] {
  if (!Array.isArray(hallazgos)) return [];
  const consultadas = new Set(paginas.map((p) => claveUrl(p.url)).filter((u) => u !== null));
  const vistos = new Set<string>();
  const depurados: HallazgoHilo[] = [];
  for (const h of hallazgos) {
    const dato = texto(campo(h, "dato"));
    const url = texto(campo(h, "url"));
    const clave = url ? claveUrl(url) : null;
    if (!dato || fraseVacia(dato) || !url || !clave || !consultadas.has(clave)) continue;
    const firma = `${dato.toLowerCase()}|${clave}`;
    if (vistos.has(firma)) continue;
    vistos.add(firma);
    depurados.push({ dato, url });
    if (depurados.length === MAX_HALLAZGOS) break;
  }
  return depurados;
}

/**
 * El informe de la investigación con los hallazgos del hilo en su sección.
 * Los turnos siguientes y los ajustes leen ese informe, así lo que Hugo
 * encontró conversando cuenta como fuente igual que lo de la investigación.
 * Una línea que ya está en el informe no se repite.
 */
export function anexarHallazgos(informe: string | null, hallazgos: HallazgoHilo[]): string | null {
  const base = informe?.trim() ?? "";
  const lineas = hallazgos.map((h) => `- ${h.dato} Fuente: ${h.url}`).filter((l) => !base.includes(l));
  if (lineas.length === 0) return informe;
  const inicio = base.indexOf(SECCION_HALLAZGOS_HILO);
  if (inicio === -1) return [base, `${SECCION_HALLAZGOS_HILO}\n${lineas.join("\n")}`].filter(Boolean).join("\n\n");
  // La sección ya existe: las líneas nuevas van al final de ella, antes de la siguiente.
  const siguiente = base.indexOf("\n## ", inicio + SECCION_HALLAZGOS_HILO.length);
  const seccion = `${base.slice(0, siguiente === -1 ? base.length : siguiente).trimEnd()}\n${lineas.join("\n")}`;
  return siguiente === -1 ? seccion : `${seccion}\n\n${base.slice(siguiente).trimStart()}`;
}
