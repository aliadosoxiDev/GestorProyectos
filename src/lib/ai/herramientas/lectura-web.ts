import "server-only";
import { createHash } from "node:crypto";
import { cantidadesDeTabla } from "./filas-web";
import { encabezadoDeHoja } from "./libro-web";

export type DocumentoWeb = {
  url: string;
  titulo: string | null;
  paginas: string[];
  pdf: boolean;
  ocr?: boolean;
  /** En un Excel, el nombre de cada hoja. `paginas` trae el texto de cada una. */
  hojas?: string[];
};
export type Fragmento = { soloReferencia?: boolean; evidencia: string; pagina: number | null; texto: string; ocr?: boolean };

const plegar = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const compacto = (s: string) => s.replace(/\s+/g, " ").trim();

/** Comillas y apóstrofos tipográficos a su forma recta, para no confundirlos con un cambio de texto. */
const signosRectos = (s: string) => s.replace(/[“”«»„]/g, "\"").replace(/[‘’‚`´]/g, "'");
const plegado = (s: string) => plegar(compacto(signosRectos(s)));

/**
 * La cita debe estar en un solo fragmento entregado, sin unir páginas ni omitir
 * palabras. Primero se busca tal cual. Si no está, se compara sin mayúsculas,
 * tildes ni comillas tipográficas: el modelo suele corregir un carácter mal
 * extraído del PDF, y eso no cambia el dato. `exacta` dice cuál de las dos coincidió.
 */
export function localizarCita(fragmentos: Fragmento[], cita: string, evidencia: string) {
  const frase = compacto(cita);
  if (frase.length < 12 || frase.length > 300) return undefined;
  const candidatos = fragmentos.filter((f) => f.evidencia === evidencia);
  const literal = candidatos.find((f) => compacto(f.texto).includes(frase));
  if (literal) return { ...literal, exacta: true };
  const flexible = candidatos.find((f) => plegado(f.texto).includes(plegado(frase)));
  return flexible && { ...flexible, exacta: false };
}

/** Número sin separadores: «45.123», «45 123» y «45123» quedan iguales. */
const cifrasDe = (s: string) =>
  (s.replace(/(\d)\s(?=\d{3}(?!\d))/g, "$1").replace(/(\d)[.,'](?=\d)/g, "$1").match(/\d+/g) ?? [])
    .map((n) => n.replace(/^0+(?=\d)/, ""));

/**
 * Cifras del dato que no aparecen en la cita ni en la fecha. Que la cita exista
 * en la página no prueba que el dato salga de ella: si el dato dice 32 % y la
 * cita dice 23 %, aquí se nota. Una conversión legítima (de pesos a millones,
 * un redondeo) también aparece, porque la comparación es literal.
 */
export function cifrasSinRespaldo(dato: string, cita: string, fecha: string | null = null) {
  const respaldo = new Set([...cifrasDe(cita), ...cifrasDe(fecha ?? "")]);
  return [...new Set(cifrasDe(dato))].filter((n) => !respaldo.has(n));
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
  if ((pagina || desdePagina) && (!(doc.pdf || doc.hojas) || inicio > doc.paginas.length)) throw new Error(doc.hojas ? "Hoja fuera del Excel" : "Página fuera del PDF");
  const fragmentos: Fragmento[] = [];
  const patron = frase && plegar(compacto(frase));
  let disponible = 12_000;
  let ultima: number | null = null;
  for (let i = inicio - 1; i < doc.paginas.length && disponible > 0; i++) {
    if (pagina && i >= pagina) break;
    let texto = doc.paginas[i].trim();
    if (!texto) continue;
    if (tablas) {
      texto = texto.split("\n").filter((linea) => linea.includes(" | ") || linea.trim().startsWith("|")).join("\n");
      if (!texto) continue;
    }
    if (doc.hojas) {
      // Una fila sin los nombres de sus columnas se presta para leer la cifra de otra.
      const encabezado = encabezadoDeHoja(texto);
      if (patron) {
        const filas = texto.split("\n").slice(encabezado.split("\n").length).filter((fila) => plegar(compacto(fila)).includes(patron));
        if (!filas.length && !plegar(compacto(encabezado)).includes(patron)) continue;
        texto = [encabezado, ...filas].join("\n");
      }
      texto = `Hoja ${i + 1}: ${doc.hojas[i]}\n${texto}`;
    } else if (patron) {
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
    const corte = (tablas || doc.hojas) && texto.length > disponible ? texto.lastIndexOf("\n", disponible) : disponible;
    if (corte <= 0) {
      disponible = 0;
      break;
    }
    const parte = texto.slice(0, corte);
    const numero = doc.pdf ? i + 1 : null;
    fragmentos.push(crearFragmento(doc, numero, parte));
    ultima = i + 1;
    disponible = parte.length < texto.length ? 0 : disponible - parte.length;
    if (fragmentos.length === 12) break;
  }
  const filas = tablas ? fragmentos.flatMap((f) =>
    cantidadesDeTabla(f.texto).map((fila) => ({ evidencia: f.evidencia, ...fila })),
  ) : [];
  const texto = fragmentos.map((f) => `[${f.evidencia}] ` + (f.pagina ? `[Página ${f.pagina}]\n` : "") + f.texto).join("\n\n");
  const limiteAlcanzado = disponible === 0 || fragmentos.length === 12;
  return {
    fragmentos,
    resultado: {
      ...(tablas && { filasNumericas: filas.slice(0, 20), filasOmitidas: Math.max(0, filas.length - 20) }),
      url: doc.url, ocr: Boolean(doc.ocr), titulo: doc.titulo, paginas: doc.pdf ? doc.paginas.length : null,
      ...(doc.hojas && { hojas: doc.hojas.slice(0, 40) }),
      texto: texto || "Sin coincidencias o sin texto extraíble. Prueba otra frase o página, o abre otro resultado. Que no esté aquí no prueba que no exista.",
      continuarDesdePagina: !pagina && limiteAlcanzado && ultima && ultima < doc.paginas.length ? ultima + 1 : null,
      limiteAlcanzado,
    },
  };
}
