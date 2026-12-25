import type { Ideacion, MensajeHilo, MensajeIdea } from "@/db/schema";
import { etiquetaCambio } from "./domain/edicion";
import { enumerar } from "@/lib/formato";
import { ESPERA_RESPUESTA_HUGO_MS, MAX_MENSAJES_RELEIDOS } from "@/features/conversaciones/conversacion";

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
export const MAX_MENSAJES_HILO = MAX_MENSAJES_RELEIDOS;
/** Lo que lee el ideador de lo que se habló antes de la primera idea. */
const MAX_MENSAJES_ANTES = 20;
const MAX_RESPUESTA_ANTES = 4000;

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

/**
 * Cómo se llegó a la idea actual: lo que se pidió en cada versión anterior y
 * cómo terminó. Lo que se habló está en los mensajes del hilo. Vacío si no hay.
 */
export function textoHistoria(cadena: VersionEnCadena[]): string {
  if (cadena.length === 0) return "";
  const bloques = cadena.map((v, n) => {
    const lineas = [`Versión ${n + 1}${v.nombre ? `: «${v.nombre}»` : ""}`];
    if (v.indicaciones?.trim()) lineas.push(`Pedido con que se ideó: ${v.indicaciones.trim()}`);
    if (v.ajustadaDesdeHilo) lineas.push("Hugo lanzó la versión siguiente desde un chat con un ajuste.");
    else if (v.estado === "rechazada" && v.comentarioRevision?.trim()) {
      lineas.push(`El equipo pidió ajustes: ${v.comentarioRevision.trim()}`);
    }
    if (v.estado === "aprobada") lineas.push("El equipo la aprobó.");
    return lineas.join("\n");
  });

  return `=== VERSIONES ANTERIORES DE LA IDEA ===\nLa idea actual viene de estas versiones. Úsalo para recordar lo que el equipo ya pidió y decidió, pero responde sobre el perfil actual.\n\n${bloques.join("\n\n")}`;
}

/** La marca de un mensaje que no se escribió sobre la versión vigente de la idea. Vacía si es de la vigente. */
export function marcaDeVersion(
  ideacionId: string | null,
  vigenteId: string | null,
  nombres: ReadonlyMap<string, string | null>,
): string {
  if (ideacionId === vigenteId) return "";
  if (ideacionId === null) return "[Antes de que hubiera una idea] ";
  const nombre = nombres.get(ideacionId);
  return `[Sobre una versión anterior de la idea${nombre ? `, «${nombre}»` : ""}] `;
}

/**
 * Lo que Hugo relee del hilo: los mensajes más recientes, cada uno con lo que
 * cambió en la ficha o el ajuste que lanzó, y una marca en los que se
 * escribieron sobre una versión anterior de la idea. Van completos: con un
 * mensaje recortado, Hugo le reclama al equipo un texto que sí mandó.
 */
export function mensajesParaHugo(
  mensajes: readonly MensajeHilo[],
  /** La versión sobre la que se contesta. Null antes de que haya una idea. */
  ideacionId: string | null,
  nombres: ReadonlyMap<string, string | null>,
): { de: MensajeIdea["de"]; texto: string }[] {
  return mensajes.slice(-MAX_MENSAJES_HILO).map((m) => {
    const notas = [
      m.de === "hugo" ? notaDeEdicion(m) : null,
      m.ajuste ? `(Lanzaste otra versión de la idea con este ajuste: ${m.ajuste})` : null,
    ].filter(Boolean);
    return { de: m.de, texto: [`${marcaDeVersion(m.ideacionId, ideacionId, nombres)}${m.texto}`, ...notas].join("\n\n") };
  });
}

/**
 * Lo que se habló en el chat antes de la primera idea, para el ideador: ahí
 * suele quedar el alcance que se acordó con Hugo. Lo del equipo va completo y
 * las respuestas largas de Hugo, recortadas y con aviso. Vacío si no se habló.
 */
export function textoConversacionPrevia(mensajes: readonly Pick<MensajeIdea, "de" | "texto" | "error">[]): string {
  const utiles = mensajes.filter((m) => !m.error);
  if (!utiles.some((m) => m.de === "equipo")) return "";
  const lineas = utiles.slice(-MAX_MENSAJES_ANTES).map((m) => {
    if (m.de === "equipo") return `Equipo: ${m.texto}`;
    const largo = m.texto.length > MAX_RESPUESTA_ANTES;
    return `Hugo: ${largo ? `${m.texto.slice(0, MAX_RESPUESTA_ANTES)} [el sistema recortó el resto de esta respuesta]` : m.texto}`;
  });
  return `=== LO QUE SE HABLÓ EN EL CHAT ANTES DE IDEAR ===\nRespeta lo que pidió y decidió el equipo. Si se contradice, vale lo más reciente, y las indicaciones escritas al idear mandan sobre el chat. Lo que dijo Hugo son antecedentes, no evidencia: comprueba sus cifras en el expediente antes de usarlas.\n\n${lineas.join("\n\n")}`;
}
