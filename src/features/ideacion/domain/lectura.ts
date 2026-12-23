import type { CoberturaIdea } from "@/db/schema";

/** Una versión sin huella sigue siendo independiente aunque tenga el mismo nombre. */
export function sinCopias<T extends { nombre: string; sha256: string | null }>(documentos: T[]) {
  const originales = new Map<string, string>();
  const copias: { nombre: string; original: string }[] = [];
  const unicos = documentos.filter(({ nombre, sha256 }) => {
    if (!sha256) return true;
    const original = originales.get(sha256);
    if (original !== undefined) {
      copias.push({ nombre, original });
      return false;
    }
    originales.set(sha256, nombre);
    return true;
  });
  return { unicos, copias };
}

type ConTexto = {
  nombre: string;
  referencia: string | null;
  texto: { version: number; estado: string; caracteres?: number | null } | null;
};

/**
 * Si el texto de un documento está por extraerse: aún no existe o es de otra
 * versión del extractor. Las copias de la biblioteca no cuentan: el ideador no las lee del expediente.
 */
export const faltaExtraer = (d: Pick<ConTexto, "referencia" | "texto">, version: number) =>
  !d.referencia && d.texto?.version !== version;

/** Lo que hay que saber del expediente antes de idear. */
export type LecturaExpediente = { total: number; pendientes: number; copiando: boolean };

/** El aviso de que el expediente está a medias, o null si ya se puede leer completo. */
export function avisoExpedienteAMedias({ total, pendientes, copiando }: LecturaExpediente): string | null {
  if (!copiando && pendientes === 0) return null;
  const partes = [
    copiando ? "Siguen llegando archivos de Drive." : "",
    pendientes > 0 ? `${pendientes === 1 ? "Falta" : "Faltan"} ${pendientes} de ${total} documentos por leer.` : "",
  ].filter(Boolean);
  return `${partes.join(" ")} Si ideas ahora, Hugo espera hasta 20 minutos a que estén listos antes de armar la idea.`;
}

/**
 * Reparte el expediente según lo que Hugo leyó. Cada documento va en un solo
 * grupo, para que la suma sea el total. Los `omitidos` por espacio quedan
 * fuera porque la traza los guarda aparte. Un documento que se extrajo al
 * consultarlo cuenta como consultado, aunque al empezar estuviera pendiente.
 */
export function coberturaDeLectura(
  documentos: readonly ConTexto[],
  leidos: { completos: readonly string[]; parciales: readonly string[]; omitidos: readonly string[] },
  version: number,
): CoberturaIdea {
  const completos = new Set(leidos.completos);
  const parciales = new Set(leidos.parciales);
  const omitidos = new Set(leidos.omitidos);
  const grupos = { completos: [], parciales: [], sinTexto: [], enProceso: [], disponibles: [], biblioteca: [], copias: [] } satisfies CoberturaIdea as Required<CoberturaIdea>;
  for (const d of documentos) {
    const pendiente = faltaExtraer(d, version);
    if (d.referencia) grupos.biblioteca.push(d.nombre);
    else if (!pendiente && (d.texto?.estado !== "texto" || !d.texto.caracteres)) grupos.sinTexto.push(d.nombre);
    else if (completos.has(d.nombre)) grupos.completos.push(d.nombre);
    else if (parciales.has(d.nombre)) grupos.parciales.push(d.nombre);
    else if (omitidos.has(d.nombre)) continue;
    else if (pendiente) grupos.enProceso.push(d.nombre);
    else grupos.disponibles.push(d.nombre);
  }
  return grupos;
}

/**
 * La cobertura de una idea con el expediente como está hoy. La traza guarda la
 * foto de cuando Hugo la propuso: después termina la extracción del texto,
 * entran o salen archivos y Hugo consulta otros desde los hilos
 * (`consultados`). `tardios` son los que no tenían texto en esa foto, ahora lo
 * tienen y Hugo sigue sin consultar: el perfil no los tuvo en cuenta.
 */
export function coberturaAlDia(
  foto: CoberturaIdea,
  documentos: readonly { nombre: string; esReferencia?: boolean; estadoTexto?: string }[],
  consultados: readonly string[],
  omitidos: readonly string[],
): { cobertura: CoberturaIdea; tardios: string[] } {
  const completos = new Set(foto.completos);
  const parciales = new Set([...foto.parciales, ...consultados]);
  const fuera = new Set(omitidos);
  const sinTextoAntes = new Set([...foto.sinTexto, ...(foto.enProceso ?? [])]);
  const cobertura = { completos: [], parciales: [], sinTexto: [], enProceso: [], disponibles: [], biblioteca: [], copias: [] } satisfies CoberturaIdea as Required<CoberturaIdea>;
  for (const d of documentos) {
    if (d.esReferencia) cobertura.biblioteca.push(d.nombre);
    else if (completos.has(d.nombre)) cobertura.completos.push(d.nombre);
    else if (parciales.has(d.nombre)) cobertura.parciales.push(d.nombre);
    else if (fuera.has(d.nombre)) continue;
    else if (!d.estadoTexto) cobertura.enProceso.push(d.nombre);
    else if (d.estadoTexto !== "texto") cobertura.sinTexto.push(d.nombre);
    else cobertura.disponibles.push(d.nombre);
  }
  return { cobertura, tardios: cobertura.disponibles.filter((n) => sinTextoAntes.has(n)) };
}
