/**
 * Lo que no puede salir en un documento que ve alguien de afuera (la entidad,
 * el ministerio, el contribuyente). Con la regla solo en las instrucciones,
 * DeepSeek puso en un informe para la secretaría un comentario interno sobre
 * la gerencia y los botones de la aplicación.
 */
const INTERNO: readonly { patron: RegExp; que: string }[] = [
  // Hugo como nombre de una persona o un colegio (Hugo Pérez, Víctor Hugo) sí puede ir.
  { patron: /(?<!\p{Lu}\p{L}+\s)\bHugo\b(?!\s+\p{Lu}\p{L}+)/u, que: "nombra a Hugo" },
  // Notas o marcas de trabajo propio sin frenar frases legítimas («documento interno de calidad del proveedor», «manejo interno de residuos»).
  { patron: /\b(?:comentario|uso|nota|observaci[oó]n|estudio\s+de\s+mercado|excel)\s+(?:es\s+)?intern[oa]s?\b/iu, que: "trae un comentario interno" },
  { patron: /\b(?:manejo|documento|archivo|cuadro)\s+(?:es\s+)?intern[oa]s?(?=\s*(?:[.,;:!?)]|$|\b(?:del?\s+equipo|de\s+gerencia|para\s+(?:el\s+equipo|control|gerencia|uso)|y\s+no\b)))/iu, que: "trae un comentario interno" },
  { patron: /\bbot[oó]n(?:es)?\s+(?:de\s+)?(?:aprobar|aprobaci[oó]n|idear|confirmar|declarar|declaraci[oó]n)/iu, que: "nombra botones de la aplicación" },
  { patron: /\b(?:chat|hilo)\s+(?:de\s+)?(?:estructuraci[oó]n|formulaci[oó]n|ideaci[oó]n|del\s+proyecto)/iu, que: "nombra el chat de la aplicación" },
  { patron: /\bgerencia\b[^.\n]{0,60}\bfortalec\p{L}*|\bfortalec\p{L}*[^.\n]{0,40}\bgerencia\b/iu, que: "habla de fortalecer la gerencia" },
  { patron: /\bcargad[oa]s?\s+por\s+error\b/iu, que: "cuenta un error de archivo del equipo" },
];

/** Los pasajes de un documento que no pueden salir de la oficina, con el motivo. */
export function pasajesInternos(textos: readonly string[]): { que: string; pasaje: string }[] {
  return textos.flatMap((texto) =>
    INTERNO.flatMap(({ patron, que }) => {
      const m = patron.exec(texto);
      if (!m) return [];
      const inicio = Math.max(0, m.index - 40);
      return [{ que, pasaje: texto.slice(inicio, m.index + m[0].length + 40).trim() }];
    }),
  );
}

const pasajeDe = (texto: string, desde: number, largo: number) => texto.slice(Math.max(0, desde - 40), desde + largo + 40).trim();

/** Lo que el documento deja sin resolver. */
const SIN_RESOLVER = /(?<!\p{L})por\s+(?:definir|conciliar|determinar|precisar|confirmar|cerrar)(?!\p{L})/iu;
/**
 * Entre corchetes va lo que llena quien recibe o firma («[fecha límite por definir]»),
 * salvo una nota para el equipo: la que habla del expediente, del alcance vigente o de validar. «Por validar»
 * sin corchetes es también una categoría de las sedes en los seguimientos.
 */
const CORCHETES = /\[[^\]\n]*\]/gu;
const NOTA_AL_EQUIPO = /(?<!\p{L})(?:por\s+validar|expediente|alcance\s+vigente)(?!\p{L})/iu;
/** «Contribuyente: Por definir» en una ficha es un dato cierto, no un texto a medias. */
const SOLO_ESO = /^\s*por\s+\p{L}+[\s.]*$/iu;

/** Los pasajes con un dato sin cerrar, que quien recibe el documento no puede resolver. */
export function pasajesSinResolver(textos: readonly string[]): string[] {
  return textos.flatMap((t) => {
    if (SOLO_ESO.test(t)) return [];
    const nota = [...t.matchAll(CORCHETES)].find((c) => NOTA_AL_EQUIPO.test(c[0]));
    const m = nota ?? SIN_RESOLVER.exec(t.replace(CORCHETES, (c) => " ".repeat(c.length)));
    return m ? [pasajeDe(t, m.index!, m[0].length)] : [];
  });
}

/** El código con que empieza el nombre de un archivo del expediente: «06a. Cotización patología.pdf». Uno sin letra es un número cualquiera. */
const codigoDeArchivo = (nombre: string) => /^(\d{2,3}[a-z])(?=[.\s_)-])/i.exec(nombre.split("/").at(-1)!.trim())?.[1].toLowerCase();

/** «El cuadro de diciembre», «la matriz del 7 de diciembre»: así le dice el equipo a un archivo suyo. */
const ARCHIVO_POR_FECHA =
  /(?<!\p{L})(?:cuadro|matriz|archivo|libro|excel)(?!\p{L})[^.\n]{0,40}?\sdel?\s+(?:\d{1,2}\s+de\s+)?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?!\p{L})/iu;

/**
 * Cómo llama el equipo a sus archivos, que quien recibe el documento no
 * entiende: el código del nombre o el mes. Un proveedor recibió «las áreas del
 * cuadro de diciembre reemplazan las de las cotizaciones 06a, 06b y 06c».
 */
export function referenciasInternas(textos: readonly string[], archivos: readonly string[] = []): string[] {
  const codigos = [...new Set(archivos.flatMap((a) => codigoDeArchivo(a) ?? []))];
  const patrones = [ARCHIVO_POR_FECHA, ...(codigos.length ? [new RegExp(`(?<![\\p{L}\\d.,])(?:${codigos.join("|")})(?![\\p{L}\\d])`, "iu")] : [])];
  return [
    ...new Set(
      textos.flatMap((t) =>
        patrones.flatMap((p) => {
          const m = p.exec(t);
          return m ? [pasajeDe(t, m.index, m[0].length)] : [];
        }),
      ),
    ),
  ];
}
