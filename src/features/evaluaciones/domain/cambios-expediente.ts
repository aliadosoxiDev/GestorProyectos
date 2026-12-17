import type { Veredicto } from "@/db/schema";

/** Una versión que leyó la evaluación, con el nombre que tenía el documento al evaluar. */
export type VersionEvaluada = { documentoId: string; versionId: string; nombre: string };

/** Un documento vigente del expediente con su versión actual. */
export type DocumentoVigente = { id: string; versionId: string; nombre: string };

type ResultadoCitado = { codigo: string; veredicto: Veredicto; documentosSoporte: readonly string[] };

/** Lo que cambió en el expediente desde una evaluación. Los documentos van por nombre. */
export type CambiosExpediente = {
  /** Documentos que no existían al evaluar. */
  nuevos: string[];
  /** Documentos con una versión distinta de la que se evaluó. */
  actualizados: string[];
  /** Documentos que se evaluaron y ya no están en el expediente. */
  eliminados: string[];
  /** Códigos de los requisitos que el cambio puede afectar, en el orden de los resultados. */
  requisitos: string[];
};

/** Nombre comparable: el modelo cita los soportes por nombre y puede variar mayúsculas o espacios. */
const normalizar = (nombre: string) => nombre.trim().toLocaleLowerCase("es");

/** Veredictos que un documento nuevo puede cambiar: puede ser el soporte que faltaba. */
const MEJORABLES: ReadonlySet<Veredicto> = new Set(["no_cumple", "parcial"]);

/**
 * Compara lo que leyó una evaluación con el expediente de hoy. Un requisito
 * queda posiblemente afectado si cita como soporte un documento que cambió o
 * se eliminó, o si no se cumplía y llegó un documento nuevo. Los soportes se
 * citan por nombre y dos documentos pueden llamarse igual: un nombre ambiguo
 * marca el requisito si cualquiera de los que coinciden cambió.
 */
export function cambiosDesdeEvaluacion({
  evaluadas,
  vigentes,
  resultados,
}: {
  evaluadas: readonly VersionEvaluada[];
  vigentes: readonly DocumentoVigente[];
  resultados: readonly ResultadoCitado[];
}): CambiosExpediente {
  const evaluadaPorDocumento = new Map(evaluadas.map((v) => [v.documentoId, v]));
  const vigentesPorId = new Set(vigentes.map((d) => d.id));

  const nuevos = vigentes.filter((d) => !evaluadaPorDocumento.has(d.id));
  const actualizados = vigentes.filter((d) => {
    const evaluada = evaluadaPorDocumento.get(d.id);
    return evaluada !== undefined && evaluada.versionId !== d.versionId;
  });
  const eliminados = evaluadas.filter((v) => !vigentesPorId.has(v.documentoId));

  // Los soportes citan el nombre que tenía el documento al evaluar.
  const cambiados = new Set([
    ...actualizados.map((d) => normalizar(evaluadaPorDocumento.get(d.id)!.nombre)),
    ...eliminados.map((v) => normalizar(v.nombre)),
  ]);
  const requisitos = resultados
    .filter(
      (r) =>
        r.documentosSoporte.some((s) => cambiados.has(normalizar(s))) || (nuevos.length > 0 && MEJORABLES.has(r.veredicto)),
    )
    .map((r) => r.codigo);

  return {
    nuevos: nuevos.map((d) => d.nombre),
    actualizados: actualizados.map((d) => d.nombre),
    eliminados: eliminados.map((v) => v.nombre),
    requisitos,
  };
}

/** Hay algo en el expediente que la evaluación no leyó. */
export const hayCambios = (c: CambiosExpediente) => c.nuevos.length + c.actualizados.length + c.eliminados.length > 0;
