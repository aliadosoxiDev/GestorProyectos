import type { DocumentoRequisito, FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, PerfilIdea, Proyecto } from "@/db/schema";
import { certificadosDelProyecto } from "@/features/certificados/domain/catalogo";
import { motivoDeEspera, type MomentoFormato } from "./momentos";

/** Hoja de un formato en Excel que Hugo ve y puede escribir. `hastaFila` recorta las filas de relleno. */
export type HojaFormato = { nombre: string; hastaFila?: number };

/**
 * Cómo reconocer, entre los archivos que el equipo sube a la biblioteca desde
 * la app, el original de un formato que no está en el repositorio: una
 * plantilla de esa modalidad y esa fase cuyo título coincide.
 */
export type FormatoSubido = { modalidad: Modalidad; fase: FaseProyecto; titulo: RegExp };

/**
 * Un formato de la ART que Hugo llena para el expediente. Cuándo se llena
 * depende de su entregable (`momentos.ts`). El id es el de la biblioteca de referencia, de donde sale el archivo original. Los
 * que llevan `subido` también se reconocen por modalidad, fase y título, por si
 * el equipo sube el original con otro id (ver `server/originales.ts`). Cómo se
 * llena cada uno está en
 * `server/guias.ts`.
 *
 * `reconocer` es cómo se llama el formato cuando el equipo ya lo trae en el
 * expediente (se compara sin tildes y en minúsculas): si aparece, Hugo no lo
 * llena por su cuenta. `soloAPedido` es el motivo de los que nunca se llenan
 * solos.
 */
export type Formato = {
  id: string;
  nombre: string;
  entregable: DocumentoRequisito;
  subido?: FormatoSubido;
  reconocer?: RegExp;
  soloAPedido?: string;
} & (
  | {
      archivo: "xlsx";
      hojas: HojaFormato[];
      /** Celdas con datos de ejemplo de la plantilla que se pueden sobrescribir, por hoja. */
      reemplazables?: Record<string, string[]>;
    }
  | { archivo: "docx" }
);

/** Una carta que no dice la fase vale para las dos. */
const CARTA_PREFACTIBILIDAD = /^(?!.*\bfactibilidad).*carta.*presentacion/;
const CARTA_FACTIBILIDAD = /^(?!.*prefactibilidad).*carta.*presentacion/;

export const FORMATOS = {
  "plantilla-requerimientos-mga": {
    id: "plantilla-requerimientos-mga",
    nombre: "Plantilla de requerimientos MGA",
    entregable: "mga",
    reconocer: /requerimientos.*\bmga\b|plantilla.*\bmga\b/,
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
    // La matriz de riesgos a secas suele ser la de la MGA, que es otra.
    reconocer: /matriz.*analisis.*riesgo|anexo 8\b.*riesgo/,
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
    reconocer: CARTA_PREFACTIBILIDAD,
    archivo: "docx",
  },
  "anexo-19-carta-prefactibilidad-convenio": {
    id: "anexo-19-carta-prefactibilidad-convenio",
    nombre: "Carta de presentación en prefactibilidad (Convenio)",
    entregable: "carta",
    reconocer: CARTA_PREFACTIBILIDAD,
    archivo: "docx",
  },
  "carta-presentacion-factibilidad": {
    id: "carta-presentacion-factibilidad",
    nombre: "Carta de presentación en factibilidad (Fiducia)",
    entregable: "carta",
    reconocer: CARTA_FACTIBILIDAD,
    archivo: "docx",
  },
  "anexo-22-carta-factibilidad-convenio": {
    id: "anexo-22-carta-factibilidad-convenio",
    nombre: "Carta de presentación en factibilidad (Convenio)",
    entregable: "carta",
    reconocer: CARTA_FACTIBILIDAD,
    archivo: "docx",
  },
  "anexo-9-oxi-r-carta-prefactibilidad": {
    id: "anexo-9-oxi-r-carta-prefactibilidad",
    nombre: "Carta de presentación en prefactibilidad (OXI-R)",
    entregable: "carta",
    reconocer: CARTA_PREFACTIBILIDAD,
    archivo: "docx",
    subido: { modalidad: "oxi_reconstruccion", fase: "prefactibilidad", titulo: /carta/i },
  },
  "anexo-10-oxi-r-carta-factibilidad": {
    id: "anexo-10-oxi-r-carta-factibilidad",
    nombre: "Carta de presentación en factibilidad (OXI-R)",
    entregable: "carta",
    reconocer: CARTA_FACTIBILIDAD,
    archivo: "docx",
    subido: { modalidad: "oxi_reconstruccion", fase: "factibilidad", titulo: /carta/i },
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
    reconocer: /encuesta.*diagnostic|diagnostic.*encuesta/,
    soloAPedido: "Se completa en campo, en cada institución. Si la pides, Hugo deja la plantilla con los datos del municipio.",
    archivo: "docx",
  },
  "cuadros-diagnostico-educacion": {
    id: "cuadros-diagnostico-educacion",
    nombre: "Cuadros de diagnóstico de educación",
    entregable: "sectoriales",
    reconocer: /cuadros?.*diagnostic/,
    archivo: "xlsx",
    hojas: [{ nombre: "Cuadro Vs Final 2024 x Sede", hastaFila: 60 }],
  },
} as const satisfies Record<string, Formato>;

export type IdFormato = keyof typeof FORMATOS;

/** Orden oficial de carpeta para que la lista no salte cuando los estados cambian en paralelo. */
const ORDEN_CARPETA: readonly IdFormato[] = [
  "anexo-6-carta-prefactibilidad-fiducia",
  "anexo-19-carta-prefactibilidad-convenio",
  "carta-presentacion-factibilidad",
  "anexo-22-carta-factibilidad-convenio",
  "anexo-9-oxi-r-carta-prefactibilidad",
  "anexo-10-oxi-r-carta-factibilidad",
  "plantilla-requerimientos-mga",
  "anexo-8-matriz-riesgos",
  "certificado-alcalde",
  "certificado-gobernador",
  "certificado-planeacion-municipal",
  "certificado-planeacion-departamental",
  "certificado-secretaria-educacion",
  "certificado-plan-etnodesarrollo",
  "encuesta-diagnostico-dotacion-ie",
  "cuadros-diagnostico-educacion",
];

const INDICE_CARPETA = new Map<string, number>(ORDEN_CARPETA.map((id, i) => [id, i]));

/** Ordena formatos según la estructura oficial del expediente. */
export function ordenarFormatos<T extends { formato: string }>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => (INDICE_CARPETA.get(a.formato) ?? 999) - (INDICE_CARPETA.get(b.formato) ?? 999));
}

/** Lo que se mira de un archivo de la biblioteca para saber si es el original de un formato. */
type ArchivoCandidato = {
  titulo: string;
  archivo: string;
  modalidades?: Modalidad[];
  fases?: FaseProyecto[];
  subido?: unknown;
};

/** Si un archivo subido desde la app es el original de un formato: misma extensión, modalidad, fase y título. */
export function esOriginalDe(formato: Formato, doc: ArchivoCandidato): boolean {
  const { subido } = formato;
  return Boolean(
    subido &&
      doc.subido &&
      doc.archivo.toLowerCase().endsWith(`.${formato.archivo}`) &&
      doc.modalidades?.includes(subido.modalidad) &&
      doc.fases?.includes(subido.fase) &&
      subido.titulo.test(doc.titulo),
  );
}

/** Un archivo que el equipo trajo al expediente. */
export type SoporteExpediente = { id: string; nombre: string };

/** Un formato que el equipo ya tiene en el expediente, con los archivos que lo cumplen. */
export type FormatoEnExpediente = { nombre: string; formato: IdFormato; archivos: SoporteExpediente[] };

/** El nombre sin tildes, en minúsculas y con los separadores como espacios. */
const nombrePlano = (nombre: string) => nombre.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const EXTENSION_FORMATO = /\.(docx?|xls[xm]?|pdf)$/i;

/** Los archivos del equipo que por su nombre son este formato. */
export function soportesDe({ reconocer }: Formato, soportes: readonly SoporteExpediente[]): SoporteExpediente[] {
  if (!reconocer) return [];
  return soportes.filter(({ nombre }) => EXTENSION_FORMATO.test(nombre) && reconocer.test(nombrePlano(nombre)));
}

/** Un formato que todavía no se llena y por qué. Con `formato`, el equipo puede pedir un borrador antes. */
export type FormatoDiferido = { nombre: string; motivo: string; formato?: IdFormato };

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

/**
 * Si la modalidad tiene paquete en la sección Certificados, allí se redactan
 * todos los certificados de la entidad y aquí ninguno. La regla vive en el
 * catálogo de certificados para que un certificado nuevo no salga dos veces.
 */
export function certificadosEnSeccionPropia(modalidad: Modalidad | null) {
  return certificadosDelProyecto({ modalidad }).tipos.length > 0;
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

/**
 * En OXI-R la carta es una sola para Fiducia y Convenio (Anexo 9 en
 * prefactibilidad, Anexo 10 en factibilidad): no espera la opción, solo que el
 * equipo haya subido el anexo a la biblioteca.
 */
function cartaDe({ modalidad, opcion, fase }: DatosFormatos, subidos: ReadonlySet<string>): IdFormato | FormatoDiferido {
  const nombre = "Carta de presentación";
  if (!fase) return { nombre, motivo: "Falta la fase de presentación." };
  if (modalidad === "oxi_reconstruccion") {
    const [id, anexo]: [IdFormato, string] =
      fase === "prefactibilidad" ? ["anexo-9-oxi-r-carta-prefactibilidad", "Anexo 9"] : ["anexo-10-oxi-r-carta-factibilidad", "Anexo 10"];
    if (subidos.has(id)) return id;
    return { nombre, motivo: `La biblioteca no tiene el ${anexo} del Manual OXI-R, la carta en ${fase}. Súbelo como plantilla de OXI-R en ${fase} para que Hugo la llene.` };
  }
  if (!opcion) return { nombre, motivo: "Depende de la opción de vinculación (Fiducia o Convenio), que elige el contribuyente en Estructuración." };
  if (fase === "prefactibilidad") return opcion === "fiducia" ? "anexo-6-carta-prefactibilidad-fiducia" : "anexo-19-carta-prefactibilidad-convenio";
  return opcion === "fiducia" ? "carta-presentacion-factibilidad" : "anexo-22-carta-factibilidad-convenio";
}

/**
 * Los formatos que Hugo llena para este proyecto, en el orden de la carpeta,
 * y los que quedan para después con su motivo: les falta un dato o el
 * proyecto no ha llegado a su momento (`momentos.ts`). `aplicables` son todos
 * los que se pueden llenar, aunque no haya llegado su momento. `subidos` son los formatos con
 * `subido` cuyo original ya está en la biblioteca (ver
 * `server/originales.ts`): los demás de ese tipo quedan para después.
 * `soportes` son los archivos que trajo el equipo: un formato que ya está
 * entre ellos va en `enExpediente` y no se llena.
 */
export function formatosDelProyecto(
  datos: DatosFormatos,
  perfil: PerfilIdea,
  subidos: ReadonlySet<string>,
  momento: MomentoFormato,
  soportes: readonly SoporteExpediente[] = [],
) {
  const ids: IdFormato[] = [];
  const diferidos: FormatoDiferido[] = [];

  const carta = cartaDe(datos, subidos);
  if (typeof carta === "string") ids.push(carta);
  else diferidos.push(carta);

  ids.push("plantilla-requerimientos-mga", "anexo-8-matriz-riesgos");

  // Los modelos de la ART son de ZOMAC. Donde hay paquete propio (Reconstrucción) los
  // certificados los redacta Hugo con el expediente en la sección Certificados.
  if (!certificadosEnSeccionPropia(datos.modalidad)) {
    if (esDepartamental(datos)) ids.push("certificado-gobernador", "certificado-planeacion-departamental");
    else ids.push("certificado-alcalde", "certificado-planeacion-municipal");
    if (datos.lineaInversion === "educacion") ids.push("certificado-secretaria-educacion");
    if (esEtnico(perfil)) ids.push("certificado-plan-etnodesarrollo");
  }

  if (datos.lineaInversion === "educacion" && datos.tipoIntervencion !== "obra") {
    ids.push("encuesta-diagnostico-dotacion-ie", "cuadros-diagnostico-educacion");
  }

  const formatos: Formato[] = [];
  const enExpediente: FormatoEnExpediente[] = [];
  for (const id of ids) {
    const formato: Formato = FORMATOS[id];
    const archivos = soportesDe(formato, soportes);
    if (archivos.length > 0) {
      enExpediente.push({ nombre: formato.nombre, formato: id, archivos });
      continue;
    }
    const motivo = motivoDeEspera(formato.entregable, momento) ?? formato.soloAPedido;
    if (motivo) diferidos.push({ nombre: formato.nombre, motivo, formato: id });
    else formatos.push(formato);
  }
  return { formatos, diferidos, enExpediente, aplicables: ids };
}

/** Nota que acompaña siempre a un formato llenado, aparte de lo que Hugo deje pendiente. */
export function notaFormato(id: IdFormato, datos: DatosFormatos): string | null {
  if (id === "anexo-8-matriz-riesgos" && datos.modalidad === "oxi_reconstruccion") {
    return "Se llenó la matriz de la modalidad ordinaria. Verifica que corresponda al Anexo 8 del Manual OXI-R.";
  }
  return null;
}
