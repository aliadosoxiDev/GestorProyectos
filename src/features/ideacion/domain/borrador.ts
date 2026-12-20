/**
 * El perfil a medio escribir que Hugo publica mientras idea, ordenado para
 * mostrarlo: solo los campos que ya tienen texto, en el orden de la ficha.
 * Llega como JSON parcial del modelo, así que no se confía en su forma.
 */
export type SeccionBorrador = { titulo: string; textos: string[] };

const texto = (valor: unknown): string | null =>
  typeof valor === "string" && valor.trim() ? valor.trim() : null;

const textos = (valor: unknown): string[] =>
  Array.isArray(valor) ? valor.flatMap((v) => texto(v) ?? []) : [];

const campo = (valor: unknown, clave: string): unknown =>
  valor && typeof valor === "object" ? (valor as Record<string, unknown>)[clave] : undefined;

/** Los campos de la ficha que se ven crecer, en su orden. */
const CAMPOS: { titulo: string; leer: (perfil: unknown) => string[] }[] = [
  { titulo: "Nombre", leer: (p) => textos([campo(p, "nombre")]) },
  { titulo: "Resumen", leer: (p) => textos([campo(p, "resumen")]) },
  { titulo: "Problema central", leer: (p) => textos([campo(p, "problema")]) },
  { titulo: "Causas", leer: (p) => textos(campo(p, "causas")) },
  { titulo: "Efectos", leer: (p) => textos(campo(p, "efectos")) },
  { titulo: "Población beneficiaria", leer: (p) => textos([campo(campo(p, "poblacion"), "descripcion")]) },
  { titulo: "Objetivo general", leer: (p) => textos([campo(p, "objetivoGeneral")]) },
  { titulo: "Objetivos específicos", leer: (p) => textos(campo(p, "objetivosEspecificos")) },
  { titulo: "Alternativa propuesta", leer: (p) => textos([campo(campo(p, "alternativa"), "descripcion")]) },
  { titulo: "Productos", leer: (p) => textos(campo(campo(p, "alternativa"), "productos")) },
  { titulo: "Localización", leer: (p) => textos([campo(p, "localizacion")]) },
  { titulo: "Vínculo con la emergencia", leer: (p) => textos([campo(p, "vinculoEmergencia")]) },
  { titulo: "Datos por confirmar", leer: (p) => textos(campo(p, "vacios")) },
];

/**
 * Las secciones con texto del borrador. Sirve para el perfil y para el
 * planteamiento de la primera ronda, que puede traer preguntas en vez del perfil.
 */
export function seccionesBorrador(borrador: unknown): SeccionBorrador[] {
  const preguntas = Array.isArray(campo(borrador, "preguntas"))
    ? (campo(borrador, "preguntas") as unknown[]).flatMap((p) => texto(campo(p, "pregunta")) ?? [])
    : [];
  // En el planteamiento el perfil viene anidado. Sin `preguntas`, el borrador es el perfil.
  const perfil = campo(borrador, "preguntas") !== undefined ? campo(borrador, "perfil") : borrador;
  const secciones = CAMPOS.map(({ titulo, leer }) => ({ titulo, textos: leer(perfil) })).filter((s) => s.textos.length > 0);
  return preguntas.length > 0 ? [{ titulo: "Preguntas para el equipo", textos: preguntas }, ...secciones] : secciones;
}
