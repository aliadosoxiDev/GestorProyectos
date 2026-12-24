import type { FuenteIdea, ObservacionIdea } from "@/db/schema";
import { normalizarNombre } from "@/features/expediente/domain/organizar-expediente";

const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{1,5}$/i, "");
const sinCarpeta = (nombre: string) => nombre.split("/").at(-1) ?? nombre;
/** Un nombre más corto aparece por azar dentro de un título. */
const MIN_NOMBRE = 8;

/** El único que cumple, o null si no hay ninguno o hay varios. */
function unico(nombres: readonly string[], cumple: (nombre: string) => boolean): string | null {
  const hallados = [...new Set(nombres.filter(cumple))];
  return hallados.length === 1 ? hallados[0] : null;
}

/**
 * El nombre con que está guardado un documento, aunque se escriba sin carpeta,
 * sin extensión o con las tildes en otra forma: un archivo que viene de un Mac
 * o de Drive guarda «ó» como dos caracteres y no era igual al que escribía
 * Hugo. Null si no hay ninguno o si hay varios posibles.
 */
export function buscarDocumento(texto: string, nombres: readonly string[]): string | null {
  const exacto = nombres.find((n) => n === texto.trim());
  if (exacto) return exacto;
  const buscado = normalizarNombre(texto);
  if (!buscado) return null;
  const buscadoSinExtension = normalizarNombre(sinExtension(texto.trim()));
  return (
    unico(nombres, (n) => normalizarNombre(n) === buscado) ??
    unico(nombres, (n) => normalizarNombre(sinExtension(n)) === buscadoSinExtension) ??
    unico(nombres, (n) => normalizarNombre(sinCarpeta(n)) === buscado) ??
    unico(nombres, (n) => normalizarNombre(sinExtension(sinCarpeta(n))) === buscadoSinExtension)
  );
}

/**
 * El documento del expediente de donde sale una fuente. Las fichas de antes
 * guardan en `documento` una descripción y nombran el archivo en el título
 * («Seguimiento UNGRD, archivo Seguimiento_UNGRD_Sedes.xlsx, hoja Hoja1»).
 */
export function documentoDeFuente(fuente: Pick<FuenteIdea, "titulo" | "url" | "documento">, nombres: readonly string[]): string | null {
  if (fuente.url) return null;
  const directo = fuente.documento ? buscarDocumento(fuente.documento, nombres) : null;
  if (directo) return directo;
  for (const texto of [fuente.documento ?? "", fuente.titulo]) {
    const plano = ` ${normalizarNombre(texto)} `;
    const nombrado = unico(nombres, (n) => {
      const archivo = normalizarNombre(sinCarpeta(n));
      return archivo.length >= MIN_NOMBRE && plano.includes(` ${archivo} `);
    });
    if (nombrado) return nombrado;
  }
  return null;
}

/** Los documentos con nombre parecido, para que quien se equivocó copie el correcto. */
export function parecidos(texto: string, nombres: readonly string[], max = 3): string[] {
  const palabras = normalizarNombre(sinExtension(sinCarpeta(texto))).split(" ").filter((p) => p.length > 3);
  return nombres
    .map((nombre) => ({ nombre, comunes: palabras.filter((p) => normalizarNombre(nombre).includes(p)).length }))
    .filter((x) => x.comunes > 0 && x.comunes * 2 >= palabras.length)
    .sort((a, b) => b.comunes - a.comunes)
    .slice(0, max)
    .map((x) => x.nombre);
}

/** Una fuente que no es una página ni corresponde a ningún archivo. `fuente` es su posición desde 1, como en [n]. */
export type FuenteSinArchivo = { fuente: number; titulo: string };

/** La tabla ZOMAC y PDET la trae la app: no es un archivo y se cita por sus decretos. */
const TABLA_TERRITORIOS = /\b(?:zomac|pdet)\b/;

/**
 * Las fuentes que nadie puede abrir: no traen URL y su documento no está en el
 * expediente ni en la biblioteca. La ficha citaba una resolución que solo se
 * conocía por otro documento, y el validador daba por buena la cita.
 */
export function fuentesSinArchivo(fuentes: readonly FuenteIdea[], nombres: readonly string[]): FuenteSinArchivo[] {
  return fuentes.flatMap((f, i) =>
    f.url || TABLA_TERRITORIOS.test(normalizarNombre(`${f.titulo} ${f.documento ?? ""}`)) || documentoDeFuente(f, nombres)
      ? []
      : [{ fuente: i + 1, titulo: f.titulo }],
  );
}

/** Esas fuentes como las lee el validador. Null si no hay. */
export function textoSinArchivo(fuentes: readonly FuenteSinArchivo[]): string | null {
  if (!fuentes.length) return null;
  return `=== FUENTES SIN ARCHIVO: NO ESTÁN EN EL EXPEDIENTE NI EN LA BIBLIOTECA ===\n${fuentes.map((f) => `- [${f.fuente}] ${f.titulo}`).join("\n")}`;
}

/** Una sola observación para todas. La pone el código, así no depende de que el modelo la note. */
export function observacionSinArchivo(fuentes: readonly FuenteSinArchivo[]): ObservacionIdea[] {
  if (!fuentes.length) return [];
  return [
    {
      aspecto: "evidencia",
      severidad: "media",
      detalle: `No se pudo comprobar lo que se cita a estas fuentes, porque ninguna corresponde a un archivo del expediente ni de la biblioteca: ${fuentes.map((f) => `[${f.fuente}] ${f.titulo}`).join(", ")}.`,
      sugerencia:
        "Busca cada una en el expediente y pon en la fuente el nombre exacto de su archivo. Si el documento no está, súbelo o cita el archivo que lo describe, y pídelo en los soportes.",
      origen: "codigo",
    },
  ];
}
