import "server-only";


export type DocumentoWeb = { url: string; titulo: string | null; paginas: string[]; pdf: boolean; ocr?: boolean };
export type Fragmento = { pagina: number | null; texto: string; ocr?: boolean };

const plegar = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const compacto = (s: string) => s.replace(/\s+/g, " ").trim();

/** La cita debe estar en un solo fragmento entregado, sin unir páginas ni omitir signos. */
export function localizarCita(fragmentos: Fragmento[], cita: string) {
  const frase = compacto(cita);
  return frase.length >= 12 && frase.length <= 300
    ? fragmentos.find((f) => compacto(f.texto).includes(frase))
    : undefined;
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
      texto = texto.split("\n").filter((linea) => linea.trim().startsWith("|")).join("\n");
      if (!texto) continue;
    }
    if (patron) {
      texto = compacto(texto);
      const posicion = plegar(texto).indexOf(patron);
      if (posicion < 0) continue;
      texto = texto.slice(Math.max(0, posicion - 360), posicion + patron.length + 600);
    }
    const parte = texto.slice(0, disponible);
    fragmentos.push({ pagina: doc.pdf ? i + 1 : null, texto: parte, ocr: doc.ocr });
    disponible -= parte.length;
    if (fragmentos.length === 12) break;
  }
  const texto = fragmentos.map((f) => (f.pagina ? `[Página ${f.pagina}]\n` : "") + f.texto).join("\n\n");
  return {
    fragmentos,
    resultado: {
      url: doc.url, ocr: Boolean(doc.ocr), titulo: doc.titulo, paginas: doc.pdf ? doc.paginas.length : null,
      texto: texto || "Sin coincidencias o sin texto extraíble. Prueba otra frase o página.",
      continuarDesdePagina: doc.pdf && !pagina && (disponible === 0 || fragmentos.length === 12)
        ? (fragmentos.at(-1)?.pagina ?? 0) + 1 : null,
      limiteAlcanzado: disponible === 0 || fragmentos.length === 12,
    },
  };
}
