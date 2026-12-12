import type { Ideacion, MensajeHilo, MensajeIdea, OpcionHilo } from "@/db/schema";
import { enumerar, etiquetaCambio } from "./edicion";

/**
 * Tiempo tras el que un mensaje del equipo sin respuesta se da por perdido
 * (la corrida se perdió sin avisar): el hilo deja de esperar y se puede
 * escribir otra vez. Cubre los dos intentos de `conversar-idea`, de hasta 5
 * minutos cada uno (el `maxDuration` del endpoint de Inngest), más la cola.
 * Si aun así Hugo contesta tarde, su respuesta se descarta (ver `agregarMensajeIdea`).
 */
export const ESPERA_RESPUESTA_HUGO_MS = 12 * 60 * 1000;

/** Si Hugo está contestando el último mensaje del equipo. */
export function hugoContestando(conversacion: MensajeIdea[], ahora = new Date()) {
  const ultimo = conversacion.at(-1);
  return ultimo?.de === "equipo" && new Date(ultimo.en).getTime() > ahora.getTime() - ESPERA_RESPUESTA_HUGO_MS;
}

/**
 * La respuesta de Hugo a `mensajeId` que ya quedó guardada, si la hay. Si
 * `conversar-idea` se reintenta después de guardarla, la reusa en vez de
 * contestar dos veces.
 */
export function respuestaGuardada<M extends MensajeIdea>(mensajes: readonly M[], mensajeId: string): M | null {
  return mensajes.find((m) => m.de === "hugo" && m.respondeA === mensajeId && !m.error) ?? null;
}

/**
 * Cómo lanzar el ajuste que Hugo decidió, según cómo está la idea ahora y no
 * cuando empezó a contestar: si sigue en revisión, primero queda con ajustes
 * pedidos. Si ya se aprobó (también mientras Hugo escribía), la nueva versión
 * se crea sin tocar la aprobada. Null si ya no es la última versión o dejó de
 * estar propuesta.
 */
export function pasoDelAjuste(
  ultima: Pick<Ideacion, "id" | "estado"> | undefined,
  ideacionId: string,
): "revisar" | "crear" | null {
  if (ultima?.id !== ideacionId) return null;
  if (ultima.estado === "esperando_revision") return "revisar";
  if (ultima.estado === "aprobada") return "crear";
  return null;
}

/** Largo máximo de un mensaje al hilo, escrito o sugerido por Hugo. */
export const MAX_TEXTO_MENSAJE = 3000;

/** Respuestas sugeridas que se muestran bajo un mensaje de Hugo. */
export const MAX_OPCIONES = 3;
const MAX_ETIQUETA = 60;

/**
 * Las respuestas sugeridas que propuso Hugo, listas para mostrar: sin vacías,
 * sin etiquetas repetidas ni demasiado largas para un botón, sin mensajes que
 * no cabrían en el hilo, y a lo sumo `MAX_OPCIONES`.
 */
export function limpiarOpciones(opciones: OpcionHilo[] | null | undefined): OpcionHilo[] {
  const vistas = new Set<string>();
  return (opciones ?? [])
    .map((o) => ({ etiqueta: o.etiqueta.trim(), mensaje: o.mensaje.trim() }))
    .filter((o) => {
      const clave = o.etiqueta.toLowerCase();
      if (!o.etiqueta || !o.mensaje || o.etiqueta.length > MAX_ETIQUETA || o.mensaje.length > MAX_TEXTO_MENSAJE) return false;
      if (vistas.has(clave)) return false;
      vistas.add(clave);
      return true;
    })
    .slice(0, MAX_OPCIONES);
}

/** Nota que acompaña un mensaje de Hugo en lo que él relee: qué cambió en la ficha y si el equipo lo deshizo. */
export function notaDeEdicion(m: MensajeIdea): string | null {
  if (!m.edicion?.length) return null;
  const campos = enumerar(m.edicion.map((c) => etiquetaCambio(c.campo, c.indice, c.operacion)));
  return m.deshecha
    ? `(Hugo cambió en la ficha: ${campos}. El equipo deshizo ese cambio y la ficha volvió a como estaba.)`
    : `(Hugo cambió en la ficha: ${campos}.)`;
}

/** Lo que Hugo necesita de una versión anterior de la idea para recordarla. */
export type VersionAnterior = {
  id: string;
  basadaEn: string | null;
  estado: Ideacion["estado"];
  origen: Ideacion["origen"];
  indicaciones: string | null;
  comentarioRevision: string | null;
  nombre: string | null;
};

/** Tope de mensajes del hilo que relee Hugo: los más recientes. */
export const MAX_MENSAJES_HILO = 40;
const MAX_CARACTERES_MENSAJE = 1500;

/** Una versión de la cadena, con lo que se sabe por la que vino después. */
export type VersionEnCadena = VersionAnterior & {
  /** Hugo lanzó la versión siguiente desde un hilo. */
  ajustadaDesdeHilo: boolean;
};

/**
 * Las versiones de las que viene la idea actual, de la más antigua a la más
 * reciente, siguiendo `basadaEn`. No incluye la actual.
 */
export function cadenaDeVersiones(actualId: string, versiones: VersionAnterior[]): VersionEnCadena[] {
  const porId = new Map(versiones.map((v) => [v.id, v]));
  const cadena: VersionEnCadena[] = [];
  const vistas = new Set([actualId]);
  let hija = porId.get(actualId);
  let siguiente = hija?.basadaEn ?? null;
  while (siguiente && !vistas.has(siguiente)) {
    vistas.add(siguiente);
    const version = porId.get(siguiente);
    if (!version) break;
    cadena.unshift({ ...version, ajustadaDesdeHilo: hija?.origen === "hilo" });
    hija = version;
    siguiente = version.basadaEn;
  }
  return cadena;
}

const recortar = (texto: string) =>
  texto.length > MAX_CARACTERES_MENSAJE ? `${texto.slice(0, MAX_CARACTERES_MENSAJE)}…` : texto;

/**
 * Cómo se llegó a la idea actual: lo que se pidió en cada versión anterior y
 * cómo terminó. Lo que se habló está en los mensajes del hilo. Vacío si no hay.
 */
export function textoHistoria(cadena: VersionEnCadena[]): string {
  if (cadena.length === 0) return "";
  const bloques = cadena.map((v, n) => {
    const lineas = [`Versión ${n + 1}${v.nombre ? `: «${v.nombre}»` : ""}`];
    if (v.indicaciones?.trim()) lineas.push(`Pedido con que se ideó: ${recortar(v.indicaciones.trim())}`);
    if (v.ajustadaDesdeHilo) lineas.push("Hugo lanzó la versión siguiente desde un hilo con un ajuste.");
    else if (v.estado === "rechazada" && v.comentarioRevision?.trim()) {
      lineas.push(`El equipo pidió ajustes: ${recortar(v.comentarioRevision.trim())}`);
    }
    if (v.estado === "aprobada") lineas.push("El equipo la aprobó.");
    return lineas.join("\n");
  });

  return `=== VERSIONES ANTERIORES DE LA IDEA ===\nLa idea actual viene de estas versiones. Úsalo para recordar lo que el equipo ya pidió y decidió, pero responde sobre el perfil actual.\n\n${bloques.join("\n\n")}`;
}

/**
 * Lo que Hugo relee del hilo: los mensajes más recientes, cada uno con lo que
 * cambió en la ficha o el ajuste que lanzó, y una marca en los que se
 * escribieron sobre una versión anterior de la idea.
 */
export function mensajesParaHugo(
  mensajes: readonly MensajeHilo[],
  ideacionId: string,
  nombres: ReadonlyMap<string, string | null>,
): { de: MensajeIdea["de"]; texto: string }[] {
  return mensajes.slice(-MAX_MENSAJES_HILO).map((m) => {
    const notas = [
      m.de === "hugo" ? notaDeEdicion(m) : null,
      m.ajuste ? `(Lanzaste otra versión de la idea con este ajuste: ${recortar(m.ajuste)})` : null,
    ].filter(Boolean);
    const nombre = nombres.get(m.ideacionId);
    const marca = m.ideacionId === ideacionId ? "" : `[Sobre una versión anterior de la idea${nombre ? `, «${nombre}»` : ""}] `;
    return { de: m.de, texto: [`${marca}${recortar(m.texto)}`, ...notas].join("\n\n") };
  });
}
