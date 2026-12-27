import type { ObservacionIdea, PerfilIdea } from "@/db/schema";
import { citasFueraDeRango, quitarCitas, textosCitables } from "./citas";

/**
 * Revisión de forma del perfil, hecha por código y no por un modelo: un modelo
 * pequeño a veces llena un campo con el nombre del campo ("problema_central"),
 * con "null" escrito como texto o con "$0", y el validador lo deja pasar.
 */

/** Texto que no dice nada: vacío, un identificador en snake_case o un nulo escrito como texto. */
export function pareceMarcador(texto: string | null | undefined): boolean {
  const limpio = (texto ?? "").trim();
  if (!limpio) return true;
  if (/^[a-z0-9]+(?:[_.][a-z0-9]+)+$/i.test(limpio)) return true;
  return /^(?:null|undefined|none|n\/?a|ninguno|ninguna|sin dato|por definir|tbd|\.{3}|…)$/i.test(limpio);
}

/**
 * Un elemento de lista que es un pedazo de JSON o de otro campo: un modelo
 * pequeño a veces sigue escribiendo la ficha dentro de la lista ("[{",
 * "1092000000", "valor_base_cifras_promedio...").
 */
const RESTO_DE_ESTRUCTURA = /^[[{]|[}\]]\]$|\p{L}+_\p{L}+_\p{L}+/u;
const elementoVacio = (texto: string) => pareceMarcador(texto) || !/\p{L}{3}/u.test(texto) || RESTO_DE_ESTRUCTURA.test(texto.trim());

/** Un rango de costo que no es un orden de magnitud: "$0", "0", "COP 0". */
export const costoSinValor = (rango: string) => pareceMarcador(rango) || /^(?:cop|\$)?\s*0+(?:[.,]0+)*\s*(?:cop|pesos)?$/i.test(rango.trim());

/** Campo del perfil que la revisión de forma puede señalar. Al repararlo se reescribe entero. */
export type CampoReparable = keyof PerfilIdea;

/**
 * Letras de alfabetos que no se usan en español. Un modelo multilingüe a veces
 * deja una palabra en chino o en ruso a mitad de frase («condición que满足 este
 * proyecto»). Las palabras sueltas en inglés no se detectan: comparten alfabeto.
 */
const OTRO_ALFABETO =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}]+/gu;

/** Los textos de un valor del perfil, en profundidad. */
const textosDe = (valor: unknown): string[] =>
  typeof valor === "string"
    ? [valor]
    : Array.isArray(valor)
      ? valor.flatMap(textosDe)
      : valor && typeof valor === "object"
        ? Object.values(valor).flatMap(textosDe)
        : [];

/** Una falla de forma: el campo que hay que reescribir y la observación para el ideador. */
export type FallaForma = { campo: CampoReparable; observacion: ObservacionIdea };

/** Campos de texto que cuentan el proyecto y necesitan una frase de verdad. */
const CAMPOS_CON_FRASE: { campo: CampoReparable; etiqueta: string; valor: (p: PerfilIdea) => string }[] = [
  { campo: "nombre", etiqueta: "nombre", valor: (p) => p.nombre },
  { campo: "resumen", etiqueta: "resumen", valor: (p) => p.resumen },
  { campo: "problema", etiqueta: "problema central", valor: (p) => p.problema },
  { campo: "objetivoGeneral", etiqueta: "objetivo general", valor: (p) => p.objetivoGeneral },
  { campo: "alternativa", etiqueta: "descripción de la alternativa", valor: (p) => p.alternativa.descripcion },
];

/** Una frase de verdad tiene al menos tres palabras y no es un marcador. */
export const fraseVacia = (texto: string) => pareceMarcador(texto) || texto.trim().split(/\s+/).length < 3;

/**
 * Lo que el código detecta mal llenado en el perfil, con el campo que hay que
 * reescribir. Vacío si está bien.
 */
export function fallasDeForma(perfil: PerfilIdea): FallaForma[] {
  const fallas: FallaForma[] = [];
  const agregar = (campo: CampoReparable, observacion: ObservacionIdea) => fallas.push({ campo, observacion });
  for (const { campo, etiqueta, valor } of CAMPOS_CON_FRASE) {
    const texto = valor(perfil);
    if (fraseVacia(texto)) {
      agregar(campo, {
        aspecto: etiqueta === "problema central" ? "problema" : "coherencia",
        severidad: "alta",
        detalle: `El campo ${etiqueta} no tiene contenido real: dice «${texto.trim()}».`,
        sugerencia: `Escribe el ${etiqueta} como una frase completa en español.`,
      });
    }
  }
  const listas: [CampoReparable, string, string[]][] = [
    ["causas", "causas", perfil.causas],
    ["efectos", "efectos", perfil.efectos],
    ["objetivosEspecificos", "objetivos específicos", perfil.objetivosEspecificos],
    ["alternativa", "productos de la alternativa", perfil.alternativa.productos],
  ];
  for (const [campo, etiqueta, items] of listas) {
    const vacios = items.filter(elementoVacio);
    if (items.length === 0 || vacios.length > 0) {
      agregar(campo, {
        aspecto: "coherencia",
        severidad: "alta",
        detalle: items.length === 0 ? `La lista de ${etiqueta} está vacía.` : `La lista de ${etiqueta} tiene elementos sin contenido real.`,
        sugerencia: `Escribe cada elemento de ${etiqueta} como una frase completa.`,
      });
    }
  }

  // Los títulos de las fuentes son de las páginas citadas: pueden venir en otro idioma.
  for (const [campo, valor] of Object.entries(perfil) as [CampoReparable, unknown][]) {
    if (campo === "fuentes") continue;
    const ajenas = [...new Set(textosDe(valor).flatMap((t) => t.match(OTRO_ALFABETO) ?? []))];
    if (ajenas.length > 0) {
      agregar(campo, {
        aspecto: "coherencia",
        severidad: "alta",
        detalle: `El campo ${campo} tiene texto en otro idioma: «${ajenas.join("», «")}».`,
        sugerencia: "Reemplaza ese texto por su equivalente en español y deja el resto del campo igual.",
      });
    }
  }

  const fuera = [...new Set(textosCitables(perfil).flatMap((t) => citasFueraDeRango(t.texto, perfil.fuentes.length)))];
  if (fuera.length > 0) {
    agregar("fuentes", {
      aspecto: "evidencia",
      severidad: "alta",
      detalle: `El perfil cita fuentes que no existen en la lista de fuentes: [${fuera.join(", ")}] (hay ${perfil.fuentes.length}).`,
      sugerencia: "Agrega cada fuente citada a la lista de fuentes o ajusta los números [n] a su posición desde 1.",
    });
  }

  return fallas;
}

/**
 * Lo que el código detecta mal llenado en el perfil, como observaciones de
 * severidad alta para que el ideador lo corrija. Vacío si está bien.
 */
export function revisarForma(perfil: PerfilIdea): ObservacionIdea[] {
  return fallasDeForma(perfil).map((f) => f.observacion);
}

/**
 * Limpia los nulos escritos como texto en los campos que admiten null, para
 * que la pantalla no muestre "null" ni "$0" como costo, y quita corchetes [n]
 * si el modelo los puso en el nombre o la localización.
 */
/**
 * El modelo a veces escribe en la URL de una fuente del expediente "expediente
 * del proyecto" y deja el documento en null. Una URL que no es http(s) no es
 * una URL: si el texto trae una, queda esa, y si no, la fuente sale del
 * documento que nombra su título. Lo mismo si deja la URL y el documento en
 * null y escribe el nombre del archivo solo en el título, a veces con
 * «(documento del expediente)» al final. Así el validador y el cotejo de
 * cifras la tratan como un documento del expediente: antes el cotejo la
 * saltaba y daba por no respaldadas cifras que sí estaban en ese documento.
 */
function fuenteNormalizada(nulo: (texto: string | null) => string | null) {
  return (f: PerfilIdea["fuentes"][number]): PerfilIdea["fuentes"][number] => {
    const url = nulo(f.url);
    const web = url?.match(/https?:\/\/[^\s)\]]+/)?.[0] ?? null;
    const titulo = f.titulo.replace(/\s*\([^)]*expediente[^)]*\)\s*$/i, "").trim();
    // Sin `nulo`: un nombre de archivo como «Documento_Tecnico.docx» parece un marcador.
    const documento = nulo(f.documento) ?? (!web && titulo ? titulo : null);
    return { ...f, url: web, documento };
  };
}

export function normalizarPerfil(perfil: PerfilIdea): PerfilIdea {
  const nulo = (texto: string | null) => (texto === null || pareceMarcador(texto) ? null : texto);
  return {
    ...perfil,
    nombre: quitarCitas(perfil.nombre),
    localizacion: quitarCitas(perfil.localizacion),
    poblacion: { ...perfil.poblacion, fuente: nulo(perfil.poblacion.fuente) },
    vinculoEmergencia: nulo(perfil.vinculoEmergencia),
    costoEstimado: perfil.costoEstimado && !costoSinValor(perfil.costoEstimado.rango) ? perfil.costoEstimado : null,
    fuentes: perfil.fuentes.map(fuenteNormalizada(nulo)),
  };
}
