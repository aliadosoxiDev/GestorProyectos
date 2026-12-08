import type { ObservacionFormulacion } from "@/db/schema";
import { capituloPorId, GRUPOS, type IdGrupo } from "./capitulos";
import { bloqueEnTexto } from "./documento-texto";
import type { SalidaGrupo } from "./schemas";

/** Veces que un texto deja un dato por confirmar. */
const contar = (texto: string) => texto.match(/por confirmar/gi)?.length ?? 0;

/**
 * Los grupos que dejaron datos "por confirmar" en el texto sin declarar ningún
 * vacío. El panel le muestra al equipo los vacíos como lo que hay que
 * conseguir: un "por confirmar" que no está ahí nadie lo pide y llega así a
 * la entidad.
 *
 * Los vacíos no dicen de qué capítulo son, así que solo se puede comparar por
 * grupo y solo atrapa el caso de ninguno declarado.
 */
export function revisarPorConfirmar(salidas: Partial<Record<IdGrupo, SalidaGrupo>>): ObservacionFormulacion[] {
  return GRUPOS.flatMap((g) => {
    const salida = salidas[g.id];
    if (!salida || salida.vacios.length > 0) return [];
    const conteos = salida.capitulos
      .map((c) => ({
        id: c.id,
        veces: [...c.bloques, ...c.apartados.flatMap((a) => [{ tipo: "parrafo" as const, texto: a.titulo }, ...a.bloques])]
          .map(bloqueEnTexto)
          .reduce((total, t) => total + contar(t), 0),
      }))
      .filter((c) => c.veces > 0);
    if (conteos.length === 0) return [];

    const total = conteos.reduce((s, c) => s + c.veces, 0);
    const donde = conteos.map((c) => capituloPorId(c.id)?.titulo ?? c.id).join(", ");
    return [
      {
        capitulo: conteos[0].id,
        severidad: "media",
        origen: "codigo",
        detalle: `Hay ${total === 1 ? "un dato" : `${total} datos`} por confirmar en ${donde}, pero la redacción no declaró ningún vacío: el equipo no sabrá que debe conseguir${total === 1 ? "lo" : "los"}.`,
        sugerencia: "Agrega a los vacíos cada dato que quedó por confirmar, diciendo qué dato es y quién lo puede dar.",
      },
    ];
  });
}
