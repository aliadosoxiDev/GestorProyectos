import type { BloqueDocumento, CapituloDocumento, CifraEstimadaFase, EdicionFase, ResultadoCorregible } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { capituloPorId } from "@/features/formulacion/domain/capitulos";
import { etiquetaCambio } from "@/features/ideacion/domain/edicion";
import { enumerar } from "@/lib/formato";
import { esNotaExterna } from "./nota-externa";

/**
 * Lo que Hugo cambia en su sitio desde un hilo: fragmentos de un capítulo del
 * documento técnico en revisión, el resultado de un requisito de la
 * evaluación en revisión, vacíos del presupuesto que llena con un estimado,
 * o el modelo MGA.
 * Cada cambio guarda el antes para deshacerlo.
 */

/** Una operación de Hugo sobre un capítulo. Las busca por su texto, no por posición. */
export type OperacionCapitulo =
  | { operacion: "reemplazar"; buscar: string; reemplazo: string }
  | { operacion: "agregarParrafo"; despuesDe: string; texto: string }
  | { operacion: "agregarFila"; tabla: string; celdas: string[] }
  | { operacion: "quitarFila"; tabla: string; fila: number };

/** Un texto del capítulo que Hugo puede cambiar, con cómo escribirlo y dónde está su bloque. */
type Ranura = {
  texto: string;
  poner: (texto: string) => void;
  /** Los bloques donde está, y en qué posición. Un título de apartado no tiene posición: es el apartado. */
  bloques: BloqueDocumento[];
  posicion: number | null;
};

function ranuras(capitulo: CapituloDocumento): Ranura[] {
  const deBloques = (bloques: BloqueDocumento[]): Ranura[] =>
    bloques.flatMap((b, posicion): Ranura[] => {
      const r = (texto: string, poner: (t: string) => void): Ranura => ({ texto, poner, bloques, posicion });
      switch (b.tipo) {
        case "parrafo":
          return [r(b.texto, (t) => (b.texto = t))];
        case "lista":
          return b.items.map((item, i) => r(item, (t) => (b.items[i] = t)));
        case "tabla":
          return [
            r(b.titulo, (t) => (b.titulo = t)),
            ...b.columnas.map((c, i) => r(c, (t) => (b.columnas[i] = t))),
            ...b.filas.flatMap((fila, f) => fila.map((celda, c) => r(celda, (t) => (b.filas[f][c] = t)))),
            r(b.fuente, (t) => (b.fuente = t)),
          ];
        case "arbol":
        case "vista":
          return [];
      }
    });
  return [
    ...deBloques(capitulo.bloques),
    ...capitulo.apartados.flatMap((a) => [
      { texto: a.titulo, poner: (t: string) => (a.titulo = t), bloques: a.bloques, posicion: null },
      ...deBloques(a.bloques),
    ]),
  ];
}

const veces = (texto: string, buscar: string) => texto.split(buscar).length - 1;
const corto = (texto: string) => (texto.length > 80 ? `${texto.slice(0, 77)}...` : texto);

/** El único lugar del capítulo donde aparece `buscar`, o el error para Hugo. */
function unicaRanura(capitulo: CapituloDocumento, buscar: string): Ranura | { error: string } {
  if (!buscar.trim()) return { error: "Falta el texto a buscar." };
  const conTexto = ranuras(capitulo).filter((r) => r.texto.includes(buscar));
  const total = conTexto.reduce((n, r) => n + veces(r.texto, buscar), 0);
  if (total === 0) return { error: `No encontré «${corto(buscar)}» en el capítulo. Cópialo tal cual de leerCapitulo, dentro de un mismo párrafo, ítem o celda.` };
  if (total > 1) return { error: `«${corto(buscar)}» aparece ${total} veces en el capítulo. Agrega texto de alrededor para que sea uno solo.` };
  return conTexto[0];
}

function tablaPorTitulo(capitulo: CapituloDocumento, titulo: string) {
  const todas = [...capitulo.bloques, ...capitulo.apartados.flatMap((a) => a.bloques)].filter((b) => b.tipo === "tabla");
  const buscada = titulo.trim().toLowerCase();
  const halladas = todas.filter((t) => t.titulo.trim().toLowerCase() === buscada);
  if (halladas.length === 1) return halladas[0];
  if (halladas.length > 1) return { error: `Hay ${halladas.length} tablas con el título «${titulo}».` };
  const titulos = todas.map((t) => `«${t.titulo}»`).join(", ");
  return { error: `No hay una tabla con el título «${titulo}». ${titulos ? `Las del capítulo: ${titulos}.` : "El capítulo no tiene tablas."}` };
}

/** Quita los párrafos y los ítems que quedaron vacíos, y las listas sin ítems. */
function limpiar(bloques: BloqueDocumento[]): BloqueDocumento[] {
  return bloques
    .map((b) => (b.tipo === "lista" ? { ...b, items: b.items.filter((i) => i.trim()) } : b))
    .filter((b) => !(b.tipo === "parrafo" && !b.texto.trim()) && !(b.tipo === "lista" && b.items.length === 0));
}

const MAX_TEXTO = 6000;

/**
 * Aplica las operaciones de Hugo a un capítulo, en orden y sobre una copia.
 * Devuelve el capítulo nuevo con los fragmentos que cambiaron, o el error de
 * la primera operación que no se pudo aplicar: entonces no cambia nada.
 */
export function aplicarOperacionesCapitulo(
  original: CapituloDocumento,
  operaciones: readonly OperacionCapitulo[],
): { capitulo: CapituloDocumento; fragmentos: { antes: string | null; despues: string | null }[] } | { error: string } {
  const capitulo = structuredClone(original);
  const fragmentos: { antes: string | null; despues: string | null }[] = [];

  for (const [n, op] of operaciones.entries()) {
    const fallo = (error: string) => ({ error: operaciones.length > 1 ? `Operación ${n + 1}: ${error} No se cambió nada.` : error });
    switch (op.operacion) {
      case "reemplazar": {
        const ranura = unicaRanura(capitulo, op.buscar);
        if ("error" in ranura) return fallo(ranura.error);
        const nuevo = ranura.texto.replace(op.buscar, () => op.reemplazo);
        if (nuevo.length > MAX_TEXTO) return fallo(`El texto queda de más de ${MAX_TEXTO} caracteres: pártelo en otro párrafo.`);
        if (ranura.posicion === null && !nuevo.trim()) return fallo("Un apartado no puede quedar sin título.");
        ranura.poner(nuevo);
        fragmentos.push({ antes: ranura.texto, despues: nuevo.trim() ? nuevo : null });
        break;
      }
      case "agregarParrafo": {
        const texto = op.texto.trim();
        if (!texto) return fallo("El párrafo nuevo está vacío.");
        if (texto.length > MAX_TEXTO) return fallo(`El párrafo pasa de ${MAX_TEXTO} caracteres: pártelo en dos.`);
        const ranura = unicaRanura(capitulo, op.despuesDe);
        if ("error" in ranura) return fallo(ranura.error);
        // Después del título de un apartado, va de primero en el apartado.
        ranura.bloques.splice(ranura.posicion === null ? 0 : ranura.posicion + 1, 0, { tipo: "parrafo", texto });
        fragmentos.push({ antes: null, despues: texto });
        break;
      }
      case "agregarFila": {
        const tabla = tablaPorTitulo(capitulo, op.tabla);
        if ("error" in tabla) return fallo(tabla.error);
        if (op.celdas.length !== tabla.columnas.length) {
          return fallo(`La tabla «${tabla.titulo}» tiene ${tabla.columnas.length} columnas (${tabla.columnas.join(", ")}) y la fila trae ${op.celdas.length} celdas.`);
        }
        tabla.filas.push(op.celdas.map((c) => c.trim()));
        fragmentos.push({ antes: null, despues: op.celdas.join(" | ") });
        break;
      }
      case "quitarFila": {
        const tabla = tablaPorTitulo(capitulo, op.tabla);
        if ("error" in tabla) return fallo(tabla.error);
        if (op.fila < 1 || op.fila > tabla.filas.length) return fallo(`La tabla «${tabla.titulo}» tiene ${tabla.filas.length} filas: di cuál quitar contando desde 1.`);
        const [quitada] = tabla.filas.splice(op.fila - 1, 1);
        fragmentos.push({ antes: quitada.join(" | "), despues: null });
        break;
      }
    }
  }

  capitulo.bloques = limpiar(capitulo.bloques);
  capitulo.apartados = capitulo.apartados.map((a) => ({ ...a, bloques: limpiar(a.bloques) }));
  return { capitulo, fragmentos };
}

/**
 * Compara dos valores guardados en JSON. Postgres no conserva el orden de las
 * claves de un `jsonb`, así que se comparan con las claves ordenadas.
 */
export function mismoValor(a: unknown, b: unknown): boolean {
  const canonico = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonico)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([x], [y]) => x.localeCompare(y)).map(([k, w]) => [k, canonico(w)]))
        : v;
  return JSON.stringify(canonico(a)) === JSON.stringify(canonico(b));
}

/** Los cambios de la ficha de la idea no pasan por el registro del turno: los lleva su propia sesión (`herramientasFicha`). */
type EdicionRegistrada = Exclude<EdicionFase, { tipo: "idea" | "armado" }>;

const clave = (e: EdicionRegistrada) =>
  e.tipo === "capitulo"
    ? `capitulo:${e.formulacionId}:${e.capitulo}`
    : e.tipo === "requisito"
      ? `requisito:${e.evaluacionId}:${e.codigo}`
      : `${e.tipo}:${e.proyectoId}`;

/** Una cifra del presupuesto se reconoce por dónde está, sin el valor. */
/** Una cifra cambiada dos veces en el turno: lo de antes es lo del primer cambio, así deshacer vuelve a como estaba al empezar. */
function conAntesDe(c: CifraEstimadaFase, anterior: CifraEstimadaFase): CifraEstimadaFase {
  const junta: CifraEstimadaFase = { ...c, antes: anterior.antes };
  if (anterior.valorAntes === undefined) delete junta.valorAntes;
  else junta.valorAntes = anterior.valorAntes;
  return junta;
}

const claveCifra = (c: CifraEstimadaFase) =>
  JSON.stringify(
    Object.entries(c.donde)
      .filter(([k]) => k !== "valor")
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** Lo que se agrega a la respuesta de Hugo si un cambio suyo no se pudo guardar. */
export const NOTA_EDICION_NO_GUARDADA =
  "_Algo de lo que cambié no quedó guardado: la ficha, el documento, la evaluación o el modelo MGA cambió mientras contestaba, o ya no está en revisión._";

/** Cuántos capítulos o requisitos puede cambiar Hugo en un turno. */
export const MAX_EDICIONES_TURNO = 8;

/**
 * Los cambios que Hugo hace en un turno. No se guardan hasta que se guarda su
 * respuesta: así una respuesta detenida o descartada no deja nada cambiado.
 * Dos cambios al mismo capítulo o requisito se juntan en uno, con el antes del
 * primero, y lo que Hugo vuelve a leer ya trae sus cambios.
 */
export function registroEdiciones() {
  const ediciones = new Map<string, EdicionRegistrada>();
  return {
    capitulo: (formulacionId: string, capitulo: string) => {
      const e = ediciones.get(`capitulo:${formulacionId}:${capitulo}`);
      return e?.tipo === "capitulo" ? e.despues : undefined;
    },
    requisito: (evaluacionId: string, codigo: string) => {
      const e = ediciones.get(`requisito:${evaluacionId}:${codigo}`);
      return e?.tipo === "requisito" ? e.despues : undefined;
    },
    /** El modelo MGA como lo dejó Hugo en este turno, si lo cambió. */
    modelo: (proyectoId: string): ModeloMga | undefined => {
      const e = ediciones.get(`modelo:${proyectoId}`);
      return e?.tipo === "modelo" ? e.despues : undefined;
    },
    /** Las cifras del presupuesto que Hugo ya estimó en este turno. */
    estimadas: (proyectoId: string) => {
      const e = ediciones.get(`presupuesto:${proyectoId}`);
      return e?.tipo === "presupuesto" ? e.cifras : [];
    },
    anotar: (nueva: EdicionRegistrada): { ok: true } | { error: string } => {
      const k = clave(nueva);
      const previa = ediciones.get(k);
      if (nueva.tipo === "presupuesto") {
        // Las cifras se juntan: una que se vuelve a cambiar se queda con el último valor y con lo que tenía antes del turno.
        const cifras = new Map((previa?.tipo === "presupuesto" ? previa.cifras : []).map((c) => [claveCifra(c), c]));
        for (const c of nueva.cifras) {
          const anterior = cifras.get(claveCifra(c));
          cifras.set(claveCifra(c), anterior ? conAntesDe(c, anterior) : c);
        }
        if (!previa && ediciones.size >= MAX_EDICIONES_TURNO) {
          return { error: `Ya cambiaste ${MAX_EDICIONES_TURNO} capítulos o requisitos en este turno. Para más, propón una versión nueva.` };
        }
        if (cifras.size > 0) ediciones.set(k, { ...nueva, cifras: [...cifras.values()] });
        return { ok: true };
      }
      if (!previa && ediciones.size >= MAX_EDICIONES_TURNO) {
        return { error: `Ya cambiaste ${MAX_EDICIONES_TURNO} capítulos o requisitos en este turno. Para más, propón una versión nueva.` };
      }
      const junta: Exclude<EdicionRegistrada, { tipo: "presupuesto" }> =
        previa?.tipo === "capitulo" && nueva.tipo === "capitulo"
          ? { ...nueva, antes: previa.antes, fragmentos: [...previa.fragmentos, ...nueva.fragmentos] }
          : previa?.tipo === "modelo" && nueva.tipo === "modelo"
            ? { ...nueva, antes: previa.antes, cambios: [...previa.cambios, ...nueva.cambios] }
            : previa && previa.tipo !== "presupuesto"
            ? ({ ...nueva, antes: previa.antes } as typeof nueva)
            : nueva;
      if (mismoValor(junta.antes, junta.despues)) ediciones.delete(k);
      else ediciones.set(k, junta);
      return { ok: true };
    },
    todas: () => [...ediciones.values()],
  };
}

export type RegistroEdiciones = ReturnType<typeof registroEdiciones>;

export const NOMBRE_VEREDICTO: Record<ResultadoCorregible["veredicto"], string> = {
  cumple: "cumple",
  parcial: "parcial",
  no_cumple: "no cumple",
  no_aplica: "no aplica",
};

/** Qué cambió, en pocas palabras: "el capítulo Justificación", "el requisito R-03", "el modelo MGA", "3 cifras estimadas del presupuesto" o "una cifra corregida del presupuesto". */
export function etiquetaEdicion(e: EdicionFase): string {
  if (e.tipo === "capitulo") return `el capítulo ${capituloPorId(e.capitulo)?.titulo ?? e.capitulo}`;
  if (e.tipo === "requisito") return `el requisito ${e.codigo}`;
  if (e.tipo === "armado") return "el presupuesto y el cronograma";
  if (e.tipo === "modelo") return "el modelo MGA";
  if (e.tipo === "idea") return "la ficha de la idea";
  const corregidas = e.cifras.filter((c) => c.valorAntes !== undefined).length;
  const que = corregidas === 0 ? "estimada" : corregidas === e.cifras.length ? "corregida" : "cambiada";
  return e.cifras.length === 1 ? `una cifra ${que} del presupuesto` : `${e.cifras.length} cifras ${que}s del presupuesto`;
}

/** Lo que cambió un mensaje, dicho para que Hugo lo relea en el historial. Lo que llegó de Claude no se lo atribuye a él. */
export function notaDeEdicion(m: { edicion?: EdicionFase[]; deshecha?: unknown; texto?: string }): string | null {
  if (!m.edicion?.length) return null;
  const quien = esNotaExterna({ de: "hugo", texto: m.texto ?? "" }) ? "Claude" : "Hugo";
  const partes = m.edicion.map((e) =>
    e.tipo === "requisito"
      ? `${etiquetaEdicion(e)} (de ${NOMBRE_VEREDICTO[e.antes.veredicto]} a ${NOMBRE_VEREDICTO[e.despues.veredicto]})`
      : e.tipo === "presupuesto"
        ? `${etiquetaEdicion(e)} (${e.cifras.map((c) => c.etiqueta).join(", ")})`
        : e.tipo === "modelo"
          ? `${etiquetaEdicion(e)}: ${e.cambios.join(", ")}`
          : e.tipo === "idea"
            ? `${etiquetaEdicion(e)} (${enumerar(e.cambios.map((c) => etiquetaCambio(c.campo, c.indice, c.operacion)))})`
          : etiquetaEdicion(e),
  );
  const lista = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
  return m.deshecha ? `(${quien} cambió ${lista}, pero el equipo lo deshizo.)` : `(${quien} cambió ${lista}.)`;
}

/**
 * Lo que Hugo cambió desde el hilo en una formulación o una evaluación y el
 * equipo no deshizo: los capítulos o los requisitos, sin repetir. La vigencia
 * del dictamen se comprueba por edición, incluso al deshacer un cambio.
 */
export function cambiosVigentes(
  mensajes: readonly { edicion?: EdicionFase[]; deshecha?: unknown }[],
  de: { formulacionId: string } | { evaluacionId: string },
): string[] {
  const vistos = new Set<string>();
  for (const m of mensajes) {
    if (m.deshecha) continue;
    for (const e of m.edicion ?? []) {
      if (e.tipo === "capitulo" && "formulacionId" in de && e.formulacionId === de.formulacionId) vistos.add(e.capitulo);
      if (e.tipo === "requisito" && "evaluacionId" in de && e.evaluacionId === de.evaluacionId) vistos.add(e.codigo);
    }
  }
  return [...vistos];
}
