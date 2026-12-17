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
  if (/\b(cotizacion|cotizaciones|apu|precios)\b/.test(clave)) return "Cotizaciones y precios";
  return "Otros";
}

export function soportePrioritario(nombre: string) {
  const categoria = categoriaDocumento(nombre);
  return categoria === "Documentos técnicos" || categoria === "Presupuestos y cronogramas";
}
