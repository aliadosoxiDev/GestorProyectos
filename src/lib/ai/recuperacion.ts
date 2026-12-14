import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";

export type TextoConsultable = { documento: string; titulo: string; version: string | null; texto: string };
type Tramo = Omit<TextoConsultable, "texto"> & { pagina: number | null; desde: number; fragmento: string; huella: string };

const grupos = [
  "escuela colegio escolar educativo educativa educacion aula estudiante alumnado alumno",
  "hospital hospitalario hospitalaria clinica salud sanitario sanitaria",
  "desercion abandono permanencia retencion",
  "matricula matriculado escolarizacion",
  "pupitre mobiliario silla escritorio mesa mueble amoblamiento",
  "computador computadora portatil informatica tic tableta computo ordenador",
  "dotacion suministro adquisicion compra equipamiento",
  "interventoria supervision fiscalizacion",
  "reparacion rehabilitacion adecuacion mejoramiento mantenimiento restauracion",
  "carretera via vial pavimento pavimentacion camino",
  "acueducto agua potable potabilizacion",
  "saneamiento alcantarillado residual vertimiento",
  "constancia certificacion certificado acreditar acreditacion",
  "predio inmueble terreno lote titularidad propiedad",
  "tributario impuesto renta tributaria",
  "emergencia calamidad desastre damnificado afectacion",
  "presupuesto costo precio valor cotizacion",
  "beneficiario poblacion habitante",
  "cronograma plazo duracion tiempo",
  "poliza garantia aseguramiento",
  "fiducia fiduciario fiduciaria fideicomiso",
];
const vacias = new Set("las los del que por para desde con sin una unos unas sobre como cual cuales debe son mas entre cuanto donde necesita puede tienen".split(" "));
const normal = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const concepto = new Map(grupos.flatMap((g, i) => g.split(" ").map((t) => [t, i] as const)));
function tokens(s: string) {
  return [...new Set((normal(s).match(/[a-z0-9]{3,}/g) ?? []).filter((t) => !vacias.has(t)).map((t) =>
    concepto.has(t) ? t : t.length > 4 && t.endsWith("es") && concepto.has(t.slice(0, -2)) ? t.slice(0, -2) : t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t))];
}

/** En SECOP un sector compartido no basta para comparar dos objetos de compra. */
const objetos = new Set(["mobiliario", "computador", "carretera", "acueducto", "saneamiento", "interventoria", "poliza"].map((t) => concepto.get(t)!));
export function objetoCompatible(necesidad: string, descripcion: string) {
  const temas = tokens(necesidad).map((t) => concepto.get(t));
  const requeridos = temas.filter((c) => c !== undefined && objetos.has(c));
  const presentes = new Set(tokens(descripcion).map((t) => concepto.get(t)));
  const sectores = [concepto.get("escuela"), concepto.get("hospital")].filter((c) => temas.includes(c));
  if (sectores.length && !sectores.some((c) => presentes.has(c))) return false;
  if (/^\s*interventor[ií]a/i.test(descripcion) && !temas.includes(concepto.get("interventoria"))) return false;
  return !requeridos.length || requeridos.some((c) => presentes.has(c));
}

export const huellaTexto = (texto: string) => createHash("sha256").update(texto).digest("hex").slice(0, 16);

/** Ventanas con solapamiento sin cruzar páginas. Los desplazamientos son del texto original. */
export function* fragmentar({ texto, ...datos }: TextoConsultable): Generator<Tramo> {
  const huella = huellaTexto(texto);
  let inicio = 0;
  let pagina: number | null = null;
  function* hasta(fin: number) {
    for (let desde = inicio; desde < fin; desde += 1000) {
      const fragmento = texto.slice(desde, Math.min(fin, desde + 1200));
      if (fragmento.trim()) yield { ...datos, huella, pagina, desde, fragmento };
      if (desde + 1200 >= fin) break;
    }
  }
  for (const marca of texto.matchAll(/^\[Página (\d+)\][ \t]*\r?\n?/gm)) {
    yield* hasta(marca.index);
    pagina = Number(marca[1]);
    inicio = marca.index + marca[0].length;
  }
  yield* hasta(texto.length);
}

type Vectorizar = (entradas: string[]) => Promise<number[][]>;

function coseno(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length) throw new Error("Dimensiones incompatibles");
  let producto = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    producto += a[i] * b[i];
    aa += a[i] ** 2;
    bb += b[i] ** 2;
  }
  const resultado = producto / Math.sqrt(aa * bb);
  if (!Number.isFinite(resultado)) throw new Error("Vector inválido");
  return resultado;
}

/** Una petición acotada por consulta. Sin servicio configurado, el texto permanece en la aplicación. */
async function proveedor(): Promise<Vectorizar | null> {
  const { env } = await import("@/env");
  const { EMBEDDINGS_URL: url, EMBEDDINGS_MODELO: model, EMBEDDINGS_API_KEY: llave } = env;
  if (!url || !model) return null;
  return async (input) => {
    const res = await fetch(url, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", ...(llave && { Authorization: "Bearer " + llave }) },
      body: JSON.stringify({ model, input }),
    });
    if (!res.ok) throw new Error("No se pudo vectorizar la consulta");
    const { data } = z.object({
      data: z.array(z.object({ index: z.number().int(), embedding: z.array(z.number()).min(1).max(8192) })).length(input.length),
    }).parse(await res.json());
    return data.sort((a, b) => a.index - b.index).map((d, i) => {
      if (d.index !== i) throw new Error("Falta un vector");
      return d.embedding;
    });
  };
}

/** Recuperación local por términos y conceptos. El servicio opcional reordena hasta 24 candidatos. */
export async function recuperar(
  textos: TextoConsultable[], consulta: string, max = 8, vectorizar?: Vectorizar | null,
) {
  const palabras = tokens(consulta);
  const frase = normal(consulta.trim());
  const candidatos: { tramo: Tramo; puntos: number; exacto: boolean }[] = [];
  const vistos = new Set<string>();
  for (const texto of textos) {
    for (const tramo of fragmentar(texto)) {
      const contenido = normal(tramo.fragmento);
      const exacto = Boolean(frase) && contenido.includes(frase);
      const ts = new Set(tokens(contenido));
      const temas = new Set([...ts].map((t) => concepto.get(t)));
      let puntos = 0;
      for (const p of palabras) {
        if (ts.has(p)) puntos++;
        else if (concepto.has(p) && temas.has(concepto.get(p))) puntos += 0.45;
      }
      const clave = huellaTexto(contenido.replace(/\s+/g, " ").trim());
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      candidatos.push({ tramo, exacto, puntos: (exacto ? 1 : 0) + puntos / Math.max(1, palabras.length) });
      if (candidatos.length >= 64) candidatos.sort((a, b) => b.puntos - a.puntos).splice(24);
    }
  }
  const mejores = candidatos.sort((a, b) => b.puntos - a.puntos).slice(0, 24);
  let motor = "local";
  if (mejores.length && palabras.length) {
    const generar = vectorizar === undefined ? await proveedor() : vectorizar;
    if (generar) {
      try {
        const [q, ...vectores] = await generar([consulta, ...mejores.map((c) => c.tramo.fragmento)]);
        const similitudes = mejores.map((_, i) => coseno(q, vectores[i]));
        mejores.forEach((c, i) => {
          if (similitudes[i] >= 0.4) c.puntos += similitudes[i];
        });
        mejores.sort((a, b) => Number(b.exacto) - Number(a.exacto) || b.puntos - a.puntos);
        motor = "híbrido";
      } catch {
        motor = "local por fallo de embeddings";
      }
    }
  }
  const resultados: Tramo[] = [];
  for (const { tramo, puntos } of mejores) {
    if (puntos <= 0) continue;
    if (resultados.some((r) => r.documento === tramo.documento && r.pagina === tramo.pagina && Math.abs(r.desde - tramo.desde) <= 1000)) continue;
    resultados.push(tramo);
    if (resultados.length >= max) break;
  }
  return { motor, resultados };
}
