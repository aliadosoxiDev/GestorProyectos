import type { Ideacion, MensajeIdea } from "@/db/schema";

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
export function respuestaGuardada(conversacion: MensajeIdea[], mensajeId: string): MensajeIdea | null {
  const i = conversacion.findIndex((m) => m.id === mensajeId);
  const siguiente = i === -1 ? undefined : conversacion[i + 1];
  return siguiente?.de === "hugo" && !siguiente.error ? siguiente : null;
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

/** Lo que Hugo necesita de una versión anterior de la idea para recordarla. */
export type VersionAnterior = {
  id: string;
  basadaEn: string | null;
  estado: Ideacion["estado"];
  origen: Ideacion["origen"];
  indicaciones: string | null;
  comentarioRevision: string | null;
  nombre: string | null;
  conversacion: MensajeIdea[];
};

/** Tope de mensajes de versiones anteriores que se le pasan a Hugo: los más recientes. */
export const MAX_MENSAJES_HISTORIA = 40;
const MAX_CARACTERES_MENSAJE = 1500;

/** Una versión de la cadena, con lo que se sabe por la que vino después. */
export type VersionEnCadena = VersionAnterior & {
  /** Hugo lanzó la versión siguiente desde el hilo de esta. */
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
 * Lo que se pidió y se habló en las versiones anteriores, para que Hugo
 * recuerde la conversación aunque la idea se haya rehecho. Vacío si no hay.
 */
export function textoHistoria(cadena: VersionEnCadena[]): string {
  if (cadena.length === 0) return "";
  // Solo los mensajes más recientes: lo viejo pesa menos y llena el contexto.
  let restantes = MAX_MENSAJES_HISTORIA;
  const conMensajes = [...cadena].reverse().map((v) => {
    const mensajes = restantes > 0 ? v.conversacion.slice(-restantes) : [];
    restantes -= mensajes.length;
    return { v, mensajes, omitidos: v.conversacion.length - mensajes.length };
  });

  const bloques = conMensajes.reverse().map(({ v, mensajes, omitidos }, n) => {
    const lineas = [`Versión ${n + 1}${v.nombre ? `: «${v.nombre}»` : ""}`];
    if (v.indicaciones?.trim()) lineas.push(`Pedido con que se ideó: ${recortar(v.indicaciones.trim())}`);
    if (omitidos > 0) lineas.push(`(${omitidos} mensajes anteriores omitidos)`);
    for (const m of mensajes) {
      lineas.push(`${m.de === "equipo" ? "Equipo" : "Hugo"}: ${recortar(m.texto)}`);
      if (m.ajuste) lineas.push(`(Hugo lanzó otra versión con este ajuste: ${recortar(m.ajuste)})`);
    }
    if (v.estado === "rechazada" && v.comentarioRevision?.trim() && !v.ajustadaDesdeHilo) {
      lineas.push(`El equipo pidió ajustes: ${recortar(v.comentarioRevision.trim())}`);
    }
    if (v.estado === "aprobada") lineas.push("El equipo la aprobó.");
    return lineas.join("\n");
  });

  return `=== VERSIONES ANTERIORES DE LA IDEA Y LO QUE SE HABLÓ ===\nLa idea actual viene de estas versiones. Úsalo para recordar lo que el equipo ya pidió y decidió, pero responde sobre el perfil actual.\n\n${bloques.join("\n\n")}`;
}
