export const CATEGORIAS_EXPEDIENTE = [
  "Documentos técnicos", "Presupuestos y cronogramas", "Diagnósticos y encuestas",
  "Certificados y avales", "Documentos jurídicos", "Cotizaciones y precios",
  "Formación", "Otros",
] as const;

export function normalizarNombre(nombre: string) {
  return nombre.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Pistas del nombre. No sustituyen la validación del contenido. */
export function categoriaDocumento(nombre: string) {
  const clave = normalizarNombre(nombre);
  if (/\b(mga|dts?|documento tecnico|doc tecnico|ficha tecnica)\b/.test(clave)) return "Documentos técnicos";
  if (/\b(presupuestos?|cronogramas?|costos?)\b/.test(clave)) return "Presupuestos y cronogramas";
  if (/\b(encuestas?|diagnosticos?|diagnosticas?|caracterizacion)\b/.test(clave)) return "Diagnósticos y encuestas";
  if (/\b(certificados?|certificaciones?|certificacion|avales|aval)\b/.test(clave)) return "Certificados y avales";
  if (/\b(decretos?|resolucion|convenios?|acuerdos?)\b/.test(clave)) return "Documentos jurídicos";
  // "amp" es el Acuerdo Marco de Precios: su simulador genera la cotización del proyecto.
  if (/\b(cotizacion|cotizaciones|apu|precios|amp)\b/.test(clave)) return "Cotizaciones y precios";
  return "Otros";
}

/** Lo que Hugo no ha leído y cuyo nombre no da pistas. No es lo mismo que «Otros», que sí es una lectura. */
export const SIN_CLASIFICAR = "Sin clasificar";

/** Los documentos por categoría, en el orden del expediente y con lo que falta por clasificar al final. */
export function agruparExpediente<T extends { nombre: string; ficha?: { categoria: string } | null }>(documentos: readonly T[]) {
  const grupos = new Map<string, T[]>([...CATEGORIAS_EXPEDIENTE, SIN_CLASIFICAR].map((c) => [c, []]));
  for (const d of documentos) {
    const porNombre = categoriaDocumento(d.nombre);
    const categoria = d.ficha?.categoria ?? (porNombre === "Otros" ? SIN_CLASIFICAR : porNombre);
    (grupos.get(categoria) ?? grupos.get("Otros")!).push(d);
  }
  return [...grupos].filter(([, docs]) => docs.length > 0).map(([categoria, docs]) => ({ categoria, documentos: docs }));
}

const CATEGORIAS_PRIORITARIAS = new Set(["Documentos técnicos", "Presupuestos y cronogramas", "Cotizaciones y precios"]);

/** Los soportes centrales: el documento técnico, el presupuesto y las cotizaciones en que se basa. */
export function soportePrioritario(nombre: string, categoria?: string) {
  return [categoria, categoriaDocumento(nombre)].some((c) => c !== undefined && CATEGORIAS_PRIORITARIAS.has(c));
}
