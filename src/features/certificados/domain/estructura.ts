import type { CertificadoRedactado } from "@/db/schema";
import type { TipoCertificado } from "./catalogo";
import { conCuerpo } from "./forma";

const VERBO = /\b(certific[ao]|hacen? constar)\b/i;
const NOTA_INTERNA = /^[\s\d.)]*(nota (para la entidad|interna)|(qu[eé] )?(revisar )?antes de firmar)/i;

/**
 * Lo que deja un documento inservible aunque el resto esté bien: le faltan
 * numerales, no dice que certifica o trae las notas internas como texto que
 * se firma. A diferencia de los errores de forma, con uno de estos no se
 * guarda: si Hugo no lo corrige, el documento queda fallido.
 */
export function erroresDeEstructura(c: CertificadoRedactado, tipo: Pick<TipoCertificado, "firma" | "numerales">): string[] {
  const errores: string[] = [];
  const internos = c.numerales.filter((n) => NOTA_INTERNA.test(n.titulo));
  if (internos.length) errores.push("Las notas internas van solo en notaParaLaEntidad. Quita del documento el numeral que las trae, porque la entidad lo firmaría.");

  const conTexto = c.numerales.filter((n) => conCuerpo(n) && !internos.includes(n)).length;
  const esperados = tipo.numerales ?? [];
  if (conTexto < esperados.length) {
    errores.push(`El documento trae ${conTexto} numerales con texto y lleva ${esperados.length}: ${esperados.join(", ")}. Escribe los que faltan completos.`);
  }
  if (tipo.firma !== "estructurador" && !VERBO.test(c.verbo)) errores.push("Falta el verbo del certificado. Va solo en el campo verbo: CERTIFICA, CERTIFICO, CERTIFICA QUE o HACEN CONSTAR QUE.");
  return errores;
}

/** Lo que la entidad afirma sin que el expediente suela traer el soporte, con lo que hay que confirmar. */
const POR_CONFIRMAR: Record<string, { patron: RegExp; que: string; confirmar: string }> = {
  planeacion: { patron: /riesgo/i, que: "los estudios de amenaza y riesgo", confirmar: "[confirmar con los estudios de cada municipio antes de firmar]" },
  alcalde: { patron: /servicios/i, que: "los servicios sede por sede", confirmar: "[confirmar los servicios de cada sede antes de firmar]" },
  sectorial: { patron: /existencia/i, que: "los servicios sede por sede", confirmar: "[confirmar los servicios de cada sede antes de firmar]" },
};

/** Las afirmaciones que salen como un hecho, sin nada entre corchetes para confirmar. */
export function sinConfirmar(c: CertificadoRedactado, tipo: string): string[] {
  const regla = POR_CONFIRMAR[tipo];
  const numeral = regla && c.numerales.find((n) => regla.patron.test(n.titulo));
  if (!numeral || [...numeral.parrafos, ...numeral.notas, ...numeral.vinetas].some((t) => /\[[^\]]*confirm/i.test(t))) return [];
  return [`El numeral "${numeral.titulo.trim()}" afirma algo que hay que confirmar. Si el expediente no trae ${regla.que}, agrega ${regla.confirmar} al final de la frase y no digas que ya se verificó.`];
}

const POBLACION = /ind[ií]gena|afro|negr[ao]|raizal|palenquer|rrom|[eé]tnic/i;

/** Las columnas de población étnica que quedaron en blanco en todas sus filas. */
export function poblacionSinLlenar(c: CertificadoRedactado): string[] {
  return c.numerales.flatMap(({ tabla }) => {
    if (!tabla?.filas.length) return [];
    const vacias = tabla.columnas.filter((col, i) => POBLACION.test(col) && tabla.filas.every((f) => /^[\s[\]]*$/.test(f[i] ?? "")));
    if (!vacias.length) return [];
    return [`La tabla deja en blanco ${vacias.join(" y ")}. Si el expediente trae la población por establecimiento (p. ej. en la encuesta diagnóstica), escribe la tabla en el campo tabla con esas cifras y deja tablaDeDatos en null. Si no la trae, déjala en blanco.`];
  });
}

/** Espacios seguidos que ya no son formato: el modelo se quedó escribiendo en blanco. */
const MAX_BLANCOS = 1_000;

/** Recibe la respuesta por partes y dice cuándo el modelo dejó de escribir y solo manda espacios. */
export function detectorDeBlancos(max = MAX_BLANCOS) {
  let seguidos = 0;
  return (parte: string) => {
    const final = parte.length - parte.trimEnd().length;
    seguidos = final === parte.length ? seguidos + final : final;
    return seguidos >= max;
  };
}
