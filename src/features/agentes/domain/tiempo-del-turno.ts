import type { ModelMessage } from "ai";
import type { OpcionHilo } from "@/db/schema";
import { mensajesHechos } from "./retomar-corte";

/**
 * La función de Inngest tiene 300 segundos (`maxDuration`). Al cumplirlos,
 * Vercel la mata sin guardar nada y el reintento empieza de cero
 * (docs/incidentes/2026-12-turno-largo-perdido-a-los-300-segundos.md). Por eso
 * Hugo deja de trabajar antes y usa lo que queda para entregar y contestar.
 */
export const MAX_MS_TRABAJANDO = 250_000;
/** Hasta cuándo puede escribir la respuesta. Lo que falta para los 300 es para guardarla. */
export const MAX_MS_CONTESTANDO = 283_000;
/** La respuesta es corta, pero lo que piensa también cuenta: con 3.000 a veces no le alcanzaba para escribirla. */
export const MAX_SALIDA_SIN_TIEMPO = 6_000;

/** Lo que recibe el equipo. `rescatado` dice si va el Excel que se le había devuelto a Hugo para corregir. */
type Entregado = { archivos: readonly string[]; rescatado: boolean };

/**
 * Si ya va lo que el equipo pidió: un archivo que pasó sus controles. Una
 * gráfica suelta suele ser parte de un informe que no alcanzó a salir.
 */
export const yaEntrego = ({ archivos, rescatado }: Entregado) => !rescatado && archivos.some((a) => !/\.png$/i.test(a));

/**
 * Con qué empieza la respuesta si va un Excel rescatado. La pone el código: lo
 * último que leyó Hugo es que no se entregó, y una vez le dijo al equipo que
 * recibía el archivo sin cambios.
 */
export const INICIO_CON_RESCATE = "No alcancé a terminar. Abajo va el Excel con los cambios que alcancé a hacer y la lista de lo que falta revisar.";

/** La respuesta con ese inicio una sola vez: aunque se le pida no repetirlo, lo repite. Sirve también a medio escribir. */
export function conInicioDeRescate(texto: string): string {
  const escrito = texto.trim();
  if (INICIO_CON_RESCATE.startsWith(escrito)) return INICIO_CON_RESCATE;
  const resto = escrito.startsWith(INICIO_CON_RESCATE) ? escrito.slice(INICIO_CON_RESCATE.length).trim() : escrito;
  return [INICIO_CON_RESCATE, resto].filter(Boolean).join("\n\n");
}

/** Lo que lee Hugo cuando se acabó el tiempo, o el espacio de la respuesta. */
export function pedidoSinTiempo(entregado: Entregado): string {
  const { archivos, rescatado } = entregado;
  if (yaEntrego(entregado)) {
    return [
      `Ya no puedes usar más herramientas en este turno. El equipo recibe con tu respuesta: ${archivos.join(", ")}. Pasó la revisión de la aplicación, que agrega el enlace.`,
      "Contesta como al final de un turno normal: qué quedó hecho y los datos o choques que el equipo debe confirmar.",
      "No digas que te faltó releerlo o comprobarlo, no hables del tiempo ni ofrezcas seguir. Solo si el equipo pidió además otra cosa que no hiciste, o si ya habías visto un error en el archivo, dilo en una frase.",
    ].join(" ");
  }
  return [
    "Este turno llegó a su límite y ya no puedes usar herramientas. Escríbele al equipo una respuesta corta: qué quedó hecho, qué faltó y los datos o choques que ya comprobaste.",
    archivos.length
      ? `El equipo recibe con tu respuesta: ${archivos.join(", ")}. La aplicación agrega el enlace y la lista de lo que hay que revisar.`
      : "No quedó ningún archivo listo: dilo claro y no ofrezcas uno.",
    ...(rescatado
      ? [`El último Excel que la herramienta te devolvió sí se entregó, con los cambios que le hiciste. No digas que fue rechazado, que no se guardó ni que quedó como el original. Tu respuesta ya empieza así: «${INICIO_CON_RESCATE}» Sigue desde ahí sin repetirlo.`]
      : []),
    "No digas que terminaste algo que quedó a medias. Cierra diciendo que pueden pedirte que sigas.",
  ].join(" ");
}

/** Los mensajes para contestar sin tiempo: lo que alcanzó a hacer y el pedido de cierre. */
export function mensajesSinTiempo(hechos: readonly ModelMessage[], entregado: Entregado): ModelMessage[] {
  return [...mensajesHechos(hechos), { role: "user", content: pedidoSinTiempo(entregado) }];
}

/** Lo que lee el equipo si ni siquiera alcanzó a escribir la respuesta. */
export function respuestaSinTiempo(entregado: Entregado): string {
  const { archivos, rescatado } = entregado;
  if (yaEntrego(entregado)) return "Quedó el archivo, pero no alcancé a escribirte el detalle. Ábrelo y dime si quieres que te cuente qué cambió.";
  if (rescatado) return `${INICIO_CON_RESCATE} Pídeme que siga con lo que falte.`;
  return archivos.length
    ? "No alcancé a terminar en este turno. Te dejo las gráficas que salieron. Pídeme que siga con lo que falte."
    : "No alcancé a terminar en este turno ni a dejar un archivo. Pídeme que siga, o divide el pedido en partes más pequeñas.";
}

/** El botón para continuar. Dice de dónde partir, porque el turno siguiente solo ve lo que quedó en el chat. */
export function opcionSeguir(hayExcel: boolean): OpcionHilo {
  return {
    etiqueta: "Sigue con lo que faltó",
    mensaje: hayExcel
      ? "Sigue con lo que faltó. Lee primero el script del último archivo que me dejaste, parte de él y corrige solo lo que está por revisar."
      : "Sigue con lo que faltó de mi pedido anterior. Decide rápido y haz las cuentas en el código.",
  };
}
