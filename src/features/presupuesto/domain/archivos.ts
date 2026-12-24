/**
 * Los archivos que se descargan desde el paso de presupuesto y cronograma. Se
 * generan cada vez desde los datos guardados, así llevan las correcciones del
 * equipo. No entran al expediente: Hugo lee el expediente para armar el
 * presupuesto y tomaría sus propias cifras como recibidas.
 */
export const ARCHIVOS_PRESUPUESTO = {
  presupuesto: { etiqueta: "Presupuesto", plantilla: "plantilla-presupuesto", extension: "xlsx" },
  cronograma: { etiqueta: "Cronograma", plantilla: "plantilla-cronograma", extension: "xlsx" },
  certificado: { etiqueta: "Certificado de precios unitarios", plantilla: "certificado-precios-unitarios", extension: "docx" },
  riesgos: { etiqueta: "Matriz de riesgos", plantilla: "anexo-7-oxi-r-matriz-riesgos-rubro-contingente", extension: "xlsx" },
} as const;

export type ArchivoPresupuesto = keyof typeof ARCHIVOS_PRESUPUESTO;

export const esArchivoPresupuesto = (valor: string): valor is ArchivoPresupuesto => Object.hasOwn(ARCHIVOS_PRESUPUESTO, valor);

export const urlArchivoPresupuesto = (proyectoId: string, archivo: ArchivoPresupuesto) => `/api/proyectos/${proyectoId}/presupuesto/${archivo}`;
