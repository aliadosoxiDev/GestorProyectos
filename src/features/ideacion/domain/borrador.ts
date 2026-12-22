/**
 * El perfil a medio escribir que Hugo publica mientras idea, ordenado para
 * mostrarlo en la ficha: solo lo que ya tiene texto, en el orden de la ficha.
 * Llega como JSON parcial del modelo, así que no se confía en su forma.
 */
export type CampoBorrador = { clave: string; titulo: string; textos: string[]; lista: boolean };
export type Borrador = { nombre: string | null; resumen: string | null; preguntas: string[]; campos: CampoBorrador[] };

const texto = (valor: unknown): string | null =>
  typeof valor === "string" && valor.trim() ? valor.trim() : null;

const textos = (valor: unknown): string[] =>
  Array.isArray(valor) ? valor.flatMap((v) => texto(v) ?? []) : [];

const campo = (valor: unknown, clave: string): unknown =>
  valor && typeof valor === "object" ? (valor as Record<string, unknown>)[clave] : undefined;

/** Los campos del cuerpo de la ficha, en su orden. Nombre y resumen van en la cabecera. */
const CAMPOS: { clave: string; titulo: string; lista: boolean; leer: (perfil: unknown) => string[] }[] = [
  { clave: "problema", titulo: "Problema central", lista: false, leer: (p) => textos([campo(p, "problema")]) },
  { clave: "causas", titulo: "Causas", lista: true, leer: (p) => textos(campo(p, "causas")) },
  { clave: "efectos", titulo: "Efectos", lista: true, leer: (p) => textos(campo(p, "efectos")) },
  { clave: "poblacion", titulo: "Población beneficiaria", lista: false, leer: (p) => textos([campo(campo(p, "poblacion"), "descripcion")]) },
  { clave: "objetivoGeneral", titulo: "Objetivo general", lista: false, leer: (p) => textos([campo(p, "objetivoGeneral")]) },
  { clave: "objetivosEspecificos", titulo: "Objetivos específicos", lista: true, leer: (p) => textos(campo(p, "objetivosEspecificos")) },
  { clave: "alternativa", titulo: "Alternativa propuesta", lista: false, leer: (p) => textos([campo(campo(p, "alternativa"), "descripcion")]) },
  { clave: "productos", titulo: "Productos y entregables", lista: true, leer: (p) => textos(campo(campo(p, "alternativa"), "productos")) },
  { clave: "localizacion", titulo: "Localización", lista: false, leer: (p) => textos([campo(p, "localizacion")]) },
  { clave: "vinculoEmergencia", titulo: "Vínculo con la emergencia", lista: false, leer: (p) => textos([campo(p, "vinculoEmergencia")]) },
  { clave: "vacios", titulo: "Datos por confirmar", lista: true, leer: (p) => textos(campo(p, "vacios")) },
];

export const BORRADOR_VACIO: Borrador = { nombre: null, resumen: null, preguntas: [], campos: [] };

/**
 * Lee el borrador del perfil, o del planteamiento de la primera ronda, que
 * puede traer preguntas para el equipo en vez del perfil.
 */
export function leerBorrador(crudo: unknown): Borrador {
  const conPreguntas = campo(crudo, "preguntas") !== undefined;
  const preguntas = Array.isArray(campo(crudo, "preguntas"))
    ? (campo(crudo, "preguntas") as unknown[]).flatMap((p) => texto(campo(p, "pregunta")) ?? [])
    : [];
  // En el planteamiento el perfil viene anidado. Sin `preguntas`, el borrador es el perfil.
  const perfil = conPreguntas ? campo(crudo, "perfil") : crudo;
  return {
    nombre: texto(campo(perfil, "nombre")),
    resumen: texto(campo(perfil, "resumen")),
    preguntas,
    campos: CAMPOS.map(({ clave, titulo, lista, leer }) => ({ clave, titulo, lista, textos: leer(perfil) })).filter(
      (c) => c.textos.length > 0,
    ),
  };
}

/** Todos los textos del borrador en el orden en que se ven. */
const recorrido = (b: Borrador): string[] => [
  ...(b.nombre ? [b.nombre] : []),
  ...(b.resumen ? [b.resumen] : []),
  ...b.preguntas,
  ...b.campos.flatMap((c) => c.textos),
];

export const caracteresBorrador = (b: Borrador): number => recorrido(b).reduce((n, t) => n + t.length, 0);

/**
 * El borrador con solo los primeros `n` caracteres, en el orden en que se ven:
 * la ficha lo escribe de a poco aunque el modelo lo mande a saltos.
 */
export function recortarBorrador(b: Borrador, n: number): Borrador {
  let quedan = Math.max(0, n);
  const tomar = (t: string): string | null => {
    if (quedan <= 0) return null;
    const parte = t.slice(0, quedan);
    quedan -= parte.length;
    return parte;
  };
  const nombre = b.nombre ? tomar(b.nombre) : null;
  const resumen = b.resumen ? tomar(b.resumen) : null;
  const preguntas = b.preguntas.flatMap((t) => tomar(t) ?? []);
  const campos = b.campos
    .map((c) => ({ ...c, textos: c.textos.flatMap((t) => tomar(t) ?? []) }))
    .filter((c) => c.textos.length > 0);
  return { nombre, resumen, preguntas, campos };
}

/** Cómo va el worker local antes de que haya borrador (ver `avanceEnVivoSchema`). */
export type AvanceIdea = { fase: "lectura" | "generacion"; procesados: number; total: number; generados: number };

const miles = new Intl.NumberFormat("es-CO");

/**
 * El avance en palabras para la tarjeta de Hugo. `porcentaje` es lo leído del
 * contexto del turno actual (null mientras genera: no se sabe cuánto le falta).
 */
export function describirAvance(avance: AvanceIdea): { texto: string; detalle: string | null; porcentaje: number | null } {
  if (avance.fase === "lectura") {
    const porcentaje = avance.total > 0 ? Math.min(100, Math.floor((avance.procesados / avance.total) * 100)) : 0;
    return {
      texto: `Hugo lee el contexto del turno actual: ${porcentaje} %`,
      detalle: `${miles.format(avance.procesados)} de ${miles.format(avance.total)} tokens`,
      porcentaje,
    };
  }
  return {
    texto: "Hugo piensa el siguiente paso",
    detalle: avance.generados > 0 ? `${miles.format(avance.generados)} tokens generados` : null,
    porcentaje: null,
  };
}

/** La espera por el texto del expediente, con la misma forma que `describirAvance`. Null si ya está todo. */
export function describirExtraccion({ listos, total }: { listos: number; total: number }): ReturnType<typeof describirAvance> | null {
  if (listos >= total) return null;
  return {
    texto: `Leyendo el expediente, ${miles.format(listos)} de ${miles.format(total)}`,
    detalle: "Hugo empieza cuando todos los archivos estén listos",
    porcentaje: Math.floor((listos / total) * 100),
  };
}
