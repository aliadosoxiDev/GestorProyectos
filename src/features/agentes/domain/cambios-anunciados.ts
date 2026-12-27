/**
 * Hugo a veces cierra el turno diciendo que aplicó unos cambios que nunca
 * pidió a una herramienta: se le acaban los pasos buscando y escribe «Aplico
 * los cambios al modelo». El código sabe qué quedó anotado en el turno, así
 * que compara lo que dice con lo que hizo.
 */

/** «Guardé», «ya apliqué los cambios», «aplico los cambios», «quedaron guardados». */
const ANUNCIOS = [
  /(?<!\p{L})(?:guardé|apliqué|aplico|guardo|actualicé|actualizo|fijé|completé|corregí)(?!\p{L})[^.!?\n]{0,60}(?<!\p{L})(?:cambios?|modelo|mga|cadena de valor|cifras?|metas?|capítulo|presupuesto|requisito)(?!\p{L})/iu,
  /(?<!\p{L})(?:cambios?|modelo|cifras?|metas?|capítulo)(?!\p{L})[^.!?\n]{0,30}(?<!\p{L})(?:guardad[oa]s?|aplicad[oa]s?|actualizad[oa]s?)(?!\p{L})/iu,
  /(?:^|\n)\s*(?:listo[.,:]?\s+)?guardad[oa]s?[.:,]/iu,
];

/** Lo que niega el cambio, lo pide o habla de uno anterior no es un anuncio de este turno. */
const NO_ES_ANUNCIO = /(?<!\p{L})(?:no|sin|si|antes|anterior(?:es)?|cuando|puedo|podría|propongo)(?!\p{L})/iu;

/** Si la respuesta dice que en este turno quedó un cambio hecho. */
export function anunciaCambios(texto: string): boolean {
  const frases = texto.split(/(?<=[.!?])\s+|\n+/);
  return frases.some((f) => !NO_ES_ANUNCIO.test(f) && !f.trim().endsWith("?") && ANUNCIOS.some((a) => a.test(f)));
}

/** Lo que se le pide a Hugo cuando anunció un cambio que no hizo. */
export const PEDIDO_CAMBIOS_PENDIENTES =
  "Tu respuesta dice que hiciste un cambio, pero en este turno ninguna herramienta lo registró: no quedó nada. Aplica ahora los cambios que el equipo pidió con las herramientas, empezando por lo que ya tienes claro. Si no corresponde cambiar nada, no uses herramientas. Al terminar, escribe la respuesta completa para el equipo con lo que de verdad quedó y lo que falta, sin mencionar este aviso.";

/** Lo que lee el equipo si aun así no quedó nada. */
export const NOTA_SIN_CAMBIOS = "_En este turno no quedó guardado ningún cambio en el proyecto. Pídemelo otra vez si lo necesitas._";
