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

/** Un rango de costo que no es un orden de magnitud: "$0", "0", "COP 0". */
export const costoSinValor = (rango: string) => pareceMarcador(rango) || /^(?:cop|\$)?\s*0+(?:[.,]0+)*\s*(?:cop|pesos)?$/i.test(rango.trim());

/** Campos de texto que cuentan el proyecto y necesitan una frase de verdad. */
const CAMPOS_CON_FRASE: { etiqueta: string; valor: (p: PerfilIdea) => string }[] = [
  { etiqueta: "nombre", valor: (p) => p.nombre },
  { etiqueta: "resumen", valor: (p) => p.resumen },
  { etiqueta: "problema central", valor: (p) => p.problema },
  { etiqueta: "objetivo general", valor: (p) => p.objetivoGeneral },
  { etiqueta: "descripción de la alternativa", valor: (p) => p.alternativa.descripcion },
];

/** Una frase de verdad tiene al menos tres palabras y no es un marcador. */
export const fraseVacia = (texto: string) => pareceMarcador(texto) || texto.trim().split(/\s+/).length < 3;

/**
 * Lo que el código detecta mal llenado en el perfil, como observaciones de
 * severidad alta para que el ideador lo corrija. Vacío si está bien.
 */
export function revisarForma(perfil: PerfilIdea): ObservacionIdea[] {
  const observaciones: ObservacionIdea[] = [];
  for (const { etiqueta, valor } of CAMPOS_CON_FRASE) {
    const texto = valor(perfil);
    if (fraseVacia(texto)) {
      observaciones.push({
        aspecto: etiqueta === "problema central" ? "problema" : "coherencia",
        severidad: "alta",
        detalle: `El campo ${etiqueta} no tiene contenido real: dice «${texto.trim()}».`,
        sugerencia: `Escribe el ${etiqueta} como una frase completa en español.`,
      });
    }
  }
  const listas: [string, string[]][] = [
    ["causas", perfil.causas],
    ["efectos", perfil.efectos],
    ["objetivos específicos", perfil.objetivosEspecificos],
  ];
  for (const [etiqueta, items] of listas) {
    const vacios = items.filter((i) => pareceMarcador(i));
    if (items.length === 0 || vacios.length > 0) {
      observaciones.push({
        aspecto: "coherencia",
        severidad: "alta",
        detalle: items.length === 0 ? `La lista de ${etiqueta} está vacía.` : `La lista de ${etiqueta} tiene elementos sin contenido real.`,
        sugerencia: `Escribe cada elemento de ${etiqueta} como una frase completa.`,
      });
    }
  }

  const fuera = [...new Set(textosCitables(perfil).flatMap((t) => citasFueraDeRango(t.texto, perfil.fuentes.length)))];
  if (fuera.length > 0) {
    observaciones.push({
      aspecto: "evidencia",
      severidad: "alta",
      detalle: `El perfil cita fuentes que no existen en la lista de fuentes: [${fuera.join(", ")}] (hay ${perfil.fuentes.length}).`,
      sugerencia: "Agrega cada fuente citada a la lista de fuentes o ajusta los números [n] a su posición desde 1.",
    });
  }

  return observaciones;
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
 * documento que nombra su título. Así el validador y el cotejo de cifras la
 * tratan como un documento del expediente.
 */
function fuenteNormalizada(nulo: (texto: string | null) => string | null) {
  return (f: PerfilIdea["fuentes"][number]): PerfilIdea["fuentes"][number] => {
    const url = nulo(f.url);
    const web = url?.match(/https?:\/\/[^\s)\]]+/)?.[0] ?? null;
    const documento = nulo(f.documento) ?? (url && !web ? f.titulo : null);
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
