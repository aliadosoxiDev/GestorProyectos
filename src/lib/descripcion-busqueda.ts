const nombres: Record<string, string> = {
  secop1: "SECOP I", procesos: "Procesos SECOP II", contratos: "Contratos SECOP II",
  proyectos: "Proyectos DNP", ejecucion: "Ejecución DNP", contratos_bpin: "Contratos por BPIN",
  territorio: "Localización DNP", tienda: "Tienda Virtual", paa: "Plan anual de adquisiciones",
};

/** La misma descripción breve para la traza de investigación y los pasos del chat. */
export function descripcionBusqueda(herramienta: string, entrada: unknown): string | null {
  if (!entrada || typeof entrada !== "object") return null;
  const datos = entrada as Record<string, unknown>;
  const leer = (campo: string) => typeof datos[campo] === "string" ? datos[campo].trim() : "";
  const consulta = leer("query") || leer("consulta");
  const bpin = Array.isArray(datos.bpin) ? datos.bpin.filter((b) => typeof b === "string").join(", ") : leer("bpin");
  if (herramienta === "consultar_unspsc") return consulta ? "UNSPSC, " + consulta : null;
  if (herramienta === "consultar_acuerdo_marco") {
    return consulta ? ["Acuerdo marco de dotaciones escolares", consulta, leer("municipio")].filter(Boolean).join(", ") : null;
  }
  if (herramienta === "consultar_precios_unitarios") {
    return consulta ? ["Precios unitarios de la gobernación", consulta, leer("municipio") || leer("departamento")].filter(Boolean).join(", ") : null;
  }
  if (herramienta === "consultar_honorarios") {
    return ["Honorarios de la gobernación en SECOP II", leer("cargo"), leer("municipio") || leer("departamento")].filter(Boolean).join(", ");
  }
  if (herramienta !== "consultar_inversion_publica") return consulta || null;
  const fuente = leer("fuente");
  if (!Object.hasOwn(nombres, fuente)) return null;
  return [
    nombres[fuente], consulta, leer("similaresA"), leer("municipio"), leer("departamento"),
    bpin && "BPIN " + bpin, leer("unspsc") && "UNSPSC " + leer("unspsc"), leer("sector"),
    datos.obrasPorImpuestos === true && "Obras por Impuestos",
    typeof datos.anio === "number" && datos.anio,
    typeof datos.pagina === "number" && datos.pagina > 1 && "página " + datos.pagina,
  ].filter(Boolean).join(", ");
}
