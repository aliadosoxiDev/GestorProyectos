import type { DocumentoRequisito, FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, PerfilIdea, Proyecto } from "@/db/schema";

/** Hoja de un formato en Excel que Hugo ve y puede escribir. `hastaFila` recorta las filas de relleno. */
export type HojaFormato = { nombre: string; hastaFila?: number };

/**
 * Un formato de la ART que Hugo llena en Ideación con la idea aprobada. El id
 * es el de la biblioteca de referencia (`data/referencia/indice.json`), de
 * donde sale el archivo original. Cómo se llena cada uno está en
 * `server/guias.ts`.
 */
export type Formato = {
  id: string;
  nombre: string;
  entregable: DocumentoRequisito;
} & (
  | {
      archivo: "xlsx";
      hojas: HojaFormato[];
      /** Celdas con datos de ejemplo de la plantilla que se pueden sobrescribir, por hoja. */
      reemplazables?: Record<string, string[]>;
    }
  | { archivo: "docx" }
);

export const FORMATOS = {
  "plantilla-requerimientos-mga": {
    id: "plantilla-requerimientos-mga",
    nombre: "Plantilla de requerimientos MGA",
    entregable: "mga",
    archivo: "xlsx",
    hojas: [
      { nombre: "Nombre del proyecto", hastaFila: 15 },
      { nombre: "Plan de Desarrollo" },
      { nombre: "Problemática" },
      { nombre: "Participantes" },
      { nombre: "Población" },
      { nombre: "Objetivos" },
      { nombre: "Alternativa" },
      { nombre: "Análisis técnico alternativa" },
      { nombre: "Localización" },
      { nombre: "Cadena de valor" },
      { nombre: "Riesgos", hastaFila: 72 },
    ],
    reemplazables: { Localización: ["B31:I40"] },
  },
  "anexo-8-matriz-riesgos": {
    id: "anexo-8-matriz-riesgos",
    nombre: "Matriz de análisis de riesgo",
    entregable: "riesgos",
    archivo: "xlsx",
    hojas: [
      { nombre: "1. Identif_ evaluac amenaza", hastaFila: 73 },
      { nombre: "2. Análisis de vulnerabilidad", hastaFila: 17 },
      { nombre: "3. Evaluación del riesgo", hastaFila: 8 },
      { nombre: "Listas", hastaFila: 17 },
    ],
  },
  "anexo-6-carta-prefactibilidad-fiducia": {
    id: "anexo-6-carta-prefactibilidad-fiducia",
    nombre: "Carta de presentación en prefactibilidad (Fiducia)",
    entregable: "carta",
    archivo: "docx",
  },
  "anexo-19-carta-prefactibilidad-convenio": {
    id: "anexo-19-carta-prefactibilidad-convenio",
    nombre: "Carta de presentación en prefactibilidad (Convenio)",
    entregable: "carta",
    archivo: "docx",
  },
  "carta-presentacion-factibilidad": {
    id: "carta-presentacion-factibilidad",
    nombre: "Carta de presentación en factibilidad (Fiducia)",
    entregable: "carta",
    archivo: "docx",
  },
  "anexo-22-carta-factibilidad-convenio": {
    id: "anexo-22-carta-factibilidad-convenio",
    nombre: "Carta de presentación en factibilidad (Convenio)",
    entregable: "carta",
    archivo: "docx",
  },
  "certificado-alcalde": { id: "certificado-alcalde", nombre: "Certificado del alcalde", entregable: "certificados", archivo: "docx" },
  "certificado-gobernador": { id: "certificado-gobernador", nombre: "Certificado del gobernador", entregable: "certificados", archivo: "docx" },
  "certificado-planeacion-municipal": {
    id: "certificado-planeacion-municipal",
    nombre: "Certificado de la secretaría de planeación municipal",
    entregable: "certificados",
    archivo: "docx",
  },
  "certificado-planeacion-departamental": {
    id: "certificado-planeacion-departamental",
    nombre: "Certificado de la secretaría de planeación departamental",
    entregable: "certificados",
    archivo: "docx",
  },
  "certificado-secretaria-educacion": {
    id: "certificado-secretaria-educacion",
    nombre: "Certificado de la secretaría de educación",
    entregable: "certificados",
    archivo: "docx",
  },
  "certificado-plan-etnodesarrollo": {
    id: "certificado-plan-etnodesarrollo",
    nombre: "Certificado del plan de vida o de etnodesarrollo",
    entregable: "certificados",
    archivo: "docx",
  },
  "encuesta-diagnostico-dotacion-ie": {
    id: "encuesta-diagnostico-dotacion-ie",
    nombre: "Encuesta de diagnóstico para dotación de instituciones educativas",
    entregable: "sectoriales",
    archivo: "docx",
  },
  "cuadros-diagnostico-educacion": {
    id: "cuadros-diagnostico-educacion",
    nombre: "Cuadros de diagnóstico de educación",
    entregable: "sectoriales",
    archivo: "xlsx",
    hojas: [{ nombre: "Cuadro Vs Final 2024 x Sede", hastaFila: 60 }],
  },
} as const satisfies Record<string, Formato>;

export type IdFormato = keyof typeof FORMATOS;

/** Un formato que todavía no se puede llenar y por qué. */
export type FormatoDiferido = { nombre: string; motivo: string };

/** Lo que se sabe del proyecto para elegir sus formatos: lo que eligió el equipo o, si falta, lo que propuso la idea. */
export type DatosFormatos = {
  modalidad: Modalidad | null;
  opcion: OpcionVinculacion | null;
  fase: FaseProyecto | null;
  lineaInversion: LineaInversion | null;
  tipoIntervencion: string | null;
  entidad: string | null;
  municipios: string[];
};

/** Lo que el equipo eligió y, donde no eligió, la clasificación que propuso la idea. La opción solo la elige el contribuyente. */
export function datosFormatos(proyecto: Proyecto, perfil: PerfilIdea): DatosFormatos {
  const sugerida = perfil.clasificacion;
  return {
    modalidad: proyecto.modalidad ?? sugerida.modalidad,
    opcion: proyecto.opcion,
    fase: proyecto.fase ?? sugerida.fase,
    lineaInversion: proyecto.lineaInversion ?? sugerida.lineaInversion,
    tipoIntervencion: proyecto.tipoIntervencion ?? sugerida.tipoIntervencion,
    entidad: proyecto.entidad,
    municipios: proyecto.municipios,
  };
}

const ETNICO = /ind[ií]gena|resguardo|afrocolombian|comunidad(es)? negra|palenquer|raizal|[eé]tnic|cabildo|consejo comunitario/i;

/** Si la idea habla de comunidades étnicas, aplica el certificado del plan de vida o de etnodesarrollo. */
function esEtnico(perfil: PerfilIdea) {
  return ETNICO.test([perfil.poblacion.descripcion, perfil.localizacion, perfil.problema, perfil.resumen].join(" "));
}

/** La alcaldía firma si el proyecto es de un municipio. Si es de la gobernación o de varios municipios, la gobernación. */
function esDepartamental(datos: DatosFormatos) {
  if (datos.entidad) return /gobernaci[oó]n|departamento/i.test(datos.entidad);
  return datos.municipios.length !== 1;
}

function cartaDe({ modalidad, opcion, fase }: DatosFormatos): IdFormato | FormatoDiferido {
  const nombre = "Carta de presentación";
  if (modalidad === "oxi_reconstruccion") {
    return { nombre, motivo: "La biblioteca no tiene los Anexos 9 y 10 del Manual OXI-R. Súbelos para que Hugo la llene." };
  }
  if (!fase) return { nombre, motivo: "Falta la fase de presentación." };
  if (!opcion) return { nombre, motivo: "Depende de la opción de vinculación (Fiducia o Convenio), que elige el contribuyente en Estructuración." };
  if (fase === "prefactibilidad") return opcion === "fiducia" ? "anexo-6-carta-prefactibilidad-fiducia" : "anexo-19-carta-prefactibilidad-convenio";
  return opcion === "fiducia" ? "carta-presentacion-factibilidad" : "anexo-22-carta-factibilidad-convenio";
}

/**
 * Los formatos que Hugo llena para este proyecto, en el orden de la carpeta,
 * y los que quedan para después con su motivo. Los que necesitan costos o
 * estudios (presupuesto, cronograma, estructura de costos, precios
 * unitarios) no se llenan en Ideación.
 */
export function formatosDelProyecto(datos: DatosFormatos, perfil: PerfilIdea) {
  const ids: IdFormato[] = [];
  const diferidos: FormatoDiferido[] = [];

  const carta = cartaDe(datos);
  if (typeof carta === "string") ids.push(carta);
  else diferidos.push(carta);

  ids.push("plantilla-requerimientos-mga", "anexo-8-matriz-riesgos");

  if (esDepartamental(datos)) ids.push("certificado-gobernador", "certificado-planeacion-departamental");
  else ids.push("certificado-alcalde", "certificado-planeacion-municipal");
  if (datos.lineaInversion === "educacion") ids.push("certificado-secretaria-educacion");
  if (esEtnico(perfil)) ids.push("certificado-plan-etnodesarrollo");

  if (datos.lineaInversion === "educacion" && datos.tipoIntervencion !== "obra") {
    ids.push("encuesta-diagnostico-dotacion-ie", "cuadros-diagnostico-educacion");
  }

  return { formatos: ids.map((id) => FORMATOS[id]), diferidos };
}

/** Nota que acompaña siempre a un formato llenado, aparte de lo que Hugo deje pendiente. */
export function notaFormato(id: IdFormato, datos: DatosFormatos): string | null {
  if (id === "anexo-8-matriz-riesgos" && datos.modalidad === "oxi_reconstruccion") {
    return "Se llenó la matriz de la modalidad ordinaria. Verifica que corresponda al Anexo 8 del Manual OXI-R.";
  }
  return null;
}
