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

const CATEGORIAS_PRIORITARIAS = new Set(["Documentos técnicos", "Presupuestos y cronogramas", "Cotizaciones y precios"]);

/** Los soportes centrales: el documento técnico, el presupuesto y las cotizaciones en que se basa. */
export function soportePrioritario(nombre: string, categoria?: string) {
  return [categoria, categoriaDocumento(nombre)].some((c) => c !== undefined && CATEGORIAS_PRIORITARIAS.has(c));
}
