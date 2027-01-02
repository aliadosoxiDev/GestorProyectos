/** Archivos que caben en un mensaje del chat. */
export const MAX_ADJUNTOS_MENSAJE = 10;

/** Un archivo del chat como lo ve el equipo bajo el mensaje con que se envió. */
export type AdjuntoDelMensaje = {
  id: string;
  mensajeId: string;
  nombre: string;
  /** Cómo se llama en el expediente, si alguien lo pasó o ya estaba, y sigue ahí. */
  enExpediente: string | null;
};

/** Un adjunto de este chat, con lo que Hugo necesita para leerlo. */
export type AdjuntoDelHilo = AdjuntoDelMensaje & {
  storagePath: string;
  mimeType: string;
  tamanoBytes: number;
  sha256: string | null;
  /** La versión vigente de `enExpediente` tiene el mismo contenido. */
  igualAlExpediente: boolean;
  createdAt: Date;
  /** Null mientras no se haya leído. */
  estado: "texto" | "sin_texto" | "no_legible" | "danado" | null;
  paginas: number;
  texto: string | null;
};

const conMarca = (nombre: string, marca: string) => {
  const punto = nombre.lastIndexOf(".");
  return punto > 0 ? `${nombre.slice(0, punto)} (${marca})${nombre.slice(punto)}` : `${nombre} (${marca})`;
};

/**
 * Cada archivo con un nombre que no se confunde con otro: Hugo los abre por su
 * nombre, y un borrador se suele llamar igual que el documento del expediente.
 */
export function conNombreUnico<A extends { nombre: string }>(adjuntos: readonly A[], delExpediente: readonly string[]): A[] {
  const usados = new Set(delExpediente.map((n) => n.toLowerCase()));
  return adjuntos.map((a) => {
    let nombre = a.nombre;
    for (let n = 1; usados.has(nombre.toLowerCase()); n++) nombre = conMarca(a.nombre, n === 1 ? "del chat" : `del chat ${n}`);
    usados.add(nombre.toLowerCase());
    return { ...a, nombre };
  });
}

/** Los documentos del expediente que el mensaje señala con `@nombre`, en el orden en que aparecen. */
export function documentosSenalados(texto: string, documentos: readonly string[]): string[] {
  const encontrados: { nombre: string; en: number }[] = [];
  let resto = texto;
  // Los nombres largos primero: «Acta 1.pdf» no se señala porque digan «@Acta 1.pdf firmada.pdf».
  for (const nombre of [...new Set(documentos)].sort((a, b) => b.length - a.length)) {
    const marca = `@${nombre}`;
    const en = resto.indexOf(marca);
    if (en === -1) continue;
    encontrados.push({ nombre, en });
    resto = resto.replaceAll(marca, " ".repeat(marca.length));
  }
  return encontrados.sort((a, b) => a.en - b.en).map((e) => e.nombre);
}

/** Lo que lee Hugo cuando el mensaje señala documentos, o vacío si no señala ninguno. */
export function notaSenalados(nombres: readonly string[]): string {
  if (nombres.length === 0) return "";
  return `Dato de la aplicación: con @ el equipo señaló ${nombres.length === 1 ? "este documento" : "estos documentos"} del expediente: ${nombres.map((n) => `«${n}»`).join(", ")}. Su pedido es sobre ${nombres.length === 1 ? "él" : "ellos"}: ábrelos antes de contestar.`;
}

/** Lo que se manda cuando el equipo adjunta sin escribir nada. */
export const textoSoloAdjuntos = (nombres: readonly string[]) => `Mira ${nombres.length === 1 ? "este archivo" : "estos archivos"}: ${nombres.join(", ")}.`;
