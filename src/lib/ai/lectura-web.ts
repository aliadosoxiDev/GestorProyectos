import "server-only";
import { createHash } from "node:crypto";
import { cantidadesDeTabla } from "./filas-web";

export type DocumentoWeb = { url: string; titulo: string | null; paginas: string[]; pdf: boolean; ocr?: boolean };
export type Fragmento = { soloReferencia?: boolean; evidencia: string; pagina: number | null; texto: string; ocr?: boolean };

const plegar = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const compacto = (s: string) => s.replace(/\s+/g, " ").trim();

/** La cita debe estar en un solo fragmento entregado, sin unir páginas ni omitir signos. */
export function localizarCita(fragmentos: Fragmento[], cita: string, evidencia: string) {
  const frase = compacto(cita);
  return frase.length >= 12 && frase.length <= 300
    ? fragmentos.find((f) => f.evidencia === evidencia && compacto(f.texto).includes(frase))
    : undefined;
}

export function crearFragmento(doc: DocumentoWeb, pagina: number | null, texto: string): Fragmento {
  const hash = createHash("sha256").update(JSON.stringify([doc.url, pagina, texto])).digest("hex");
  return { evidencia: "E-" + hash.slice(0, 12), pagina, texto, ocr: doc.ocr };
}

export function seleccionar(
  doc: DocumentoWeb,
  { pagina, frase, tablas, desdePagina }: { pagina?: number; desdePagina?: number; frase?: string; tablas?: boolean },
) {
  if (pagina && desdePagina) throw new Error("Elige pagina o desdePagina");
  const inicio = pagina ?? desdePagina ?? 1;
  if ((pagina || desdePagina) && (!doc.pdf || inicio > doc.paginas.length)) throw new Error("Página fuera del PDF");
  const fragmentos: Fragmento[] = [];
  const patron = frase && plegar(compacto(frase));
  let disponible = 12_000;
  for (let i = inicio - 1; i < doc.paginas.length && disponible > 0; i++) {
    if (pagina && i >= pagina) break;
    let texto = doc.paginas[i].trim();
    if (!texto) continue;
    if (tablas) {
      texto = texto.split("\n").filter((linea) => linea.includes(" | ") || linea.trim().startsWith("|")).join("\n");
      if (!texto) continue;
    }
    if (patron) {
      if (tablas) {
        texto = texto.split("\n").filter((fila) => plegar(compacto(fila)).includes(patron)).join("\n");
        if (!texto) continue;
      } else {
        texto = compacto(texto);
        const posicion = plegar(texto).indexOf(patron);
        if (posicion < 0) continue;
        texto = texto.slice(Math.max(0, posicion - 360), posicion + patron.length + 600);
      }
    }
    // No convertir el comienzo de un precio cortado en una cantidad distinta.
    const corte = tablas && texto.length > disponible ? texto.lastIndexOf("\n", disponible) : disponible;
    if (corte <= 0) {
      disponible = 0;
      break;
    }
    const parte = texto.slice(0, corte);
    const numero = doc.pdf ? i + 1 : null;
    fragmentos.push(crearFragmento(doc, numero, parte));
    disponible = parte.length < texto.length ? 0 : disponible - parte.length;
    if (fragmentos.length === 12) break;
  }
  const filas = tablas ? fragmentos.flatMap((f) =>
    cantidadesDeTabla(f.texto).map((fila) => ({ evidencia: f.evidencia, ...fila })),
  ) : [];
  const texto = fragmentos.map((f) => `[${f.evidencia}] ` + (f.pagina ? `[Página ${f.pagina}]\n` : "") + f.texto).join("\n\n");
  const ultima = fragmentos.at(-1)?.pagina;
  const limiteAlcanzado = disponible === 0 || fragmentos.length === 12;
  return {
    fragmentos,
    resultado: {
      ...(tablas && { filasNumericas: filas.slice(0, 20), filasOmitidas: Math.max(0, filas.length - 20) }),
      url: doc.url, ocr: Boolean(doc.ocr), titulo: doc.titulo, paginas: doc.pdf ? doc.paginas.length : null,
      texto: texto || "Sin coincidencias o sin texto extraíble. Prueba otra frase o página.",
      continuarDesdePagina: !pagina && limiteAlcanzado && ultima && ultima < doc.paginas.length ? ultima + 1 : null,
      limiteAlcanzado,
    },
  };
}
