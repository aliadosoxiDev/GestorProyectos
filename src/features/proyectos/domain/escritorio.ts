import type { EstadoProyecto } from "@/db/schema";
import { etapaAlcanzada, type IdEtapa } from "./etapas";

/** Lo que se abre dentro de una carpeta. */
export type PiezaEscritorio = { id: string; titulo: string; descripcion: string };

export type CarpetaEscritorio = {
  id: IdCarpeta;
  titulo: string;
  descripcion: string;
  /** Desde qué etapa se trabaja. Antes se puede abrir, pero dice qué falta para empezar. */
  desde: IdEtapa;
  /** Vacío si la carpeta abre directo su contenido. */
  piezas: readonly PiezaEscritorio[];
};

export type IdCarpeta = "idea" | "alcance" | "expediente" | "mga" | "presupuesto" | "certificados" | "evaluacion" | "documento" | "radicacion";

/**
 * Las carpetas del escritorio del proyecto, por tema y no por etapa. Son
 * vistas de lo que ya hay en la base: nada se guarda ni se mueve entre ellas.
 */
export const CARPETAS: readonly CarpetaEscritorio[] = [
  {
    id: "idea",
    titulo: "Idea",
    descripcion: "La propuesta, su elegibilidad y los formatos",
    desde: "ideacion",
    piezas: [
      { id: "ficha", titulo: "Ficha de la idea", descripcion: "Perfil propuesto por Hugo, validado por un segundo agente y listo para tu revisión." },
      { id: "elegibilidad", titulo: "Elegibilidad", descripcion: "Si el proyecto cabe en su régimen por territorio y línea de inversión." },
      { id: "formatos", titulo: "Formatos", descripcion: "Los formatos del expediente que Hugo llena en cada etapa del proyecto." },
    ],
  },
  {
    id: "alcance",
    titulo: "Alcance",
    descripcion: "Los municipios, las sedes y las cantidades que cubre el proyecto hoy, con cada cambio y quién lo confirmó. Manda sobre los documentos anteriores.",
    desde: "ideacion",
    piezas: [],
  },
  {
    id: "expediente",
    titulo: "Expediente",
    descripcion: "Los soportes del proyecto. Hugo los lee para todo lo que arma, y si algo falta, súbelo aquí.",
    desde: "ideacion",
    piezas: [],
  },
  {
    id: "mga",
    titulo: "MGA",
    descripcion: "Los árboles del proyecto y los cuatro módulos de la MGA Web, con cada cifra y su respaldo",
    desde: "ideacion",
    piezas: [
      { id: "arboles", titulo: "Árboles de problemas y objetivos", descripcion: "Qué causa el problema, qué ocasiona y a qué causa responde cada objetivo." },
      { id: "identificacion", titulo: "Identificación", descripcion: "Problema, participantes, población, objetivos y alternativas de solución." },
      { id: "preparacion", titulo: "Preparación", descripcion: "Localización, cadena de valor, análisis técnico, necesidades, riesgos, operación y beneficios." },
      { id: "evaluacion", titulo: "Evaluación", descripcion: "Flujo económico, indicadores de decisión y sensibilidad." },
      { id: "programacion", titulo: "Programación", descripcion: "Indicadores de gestión, fuentes de financiación, metas, focalización y regionalización." },
      { id: "afectaciones", titulo: "Afectaciones", descripcion: "El soporte de los municipios afectados, el daño acreditado en cada sitio y las partidas que lo atienden." },
    ],
  },
  {
    id: "presupuesto",
    titulo: "Presupuesto y cronograma",
    descripcion: "Hugo los arma con el expediente y la ficha. Cada cifra dice de dónde sale y el equipo puede corregirla.",
    desde: "estructuracion",
    piezas: [],
  },
  {
    id: "certificados",
    titulo: "Certificados",
    descripcion:
      "Los que firman la gobernación, sus secretarías, los alcaldes y las autoridades étnicas para radicar ante la ART, con el anexo y las solicitudes de cotización. Hugo los redacta con el expediente, sin importar la etapa, y los deja en él.",
    desde: "ideacion",
    piezas: [],
  },
  {
    id: "evaluacion",
    titulo: "Requisitos y revisión",
    descripcion: "Los requisitos y la decisión del equipo",
    desde: "estructuracion",
    piezas: [
      { id: "requisitos", titulo: "Requisitos", descripcion: "El agente contrasta el expediente con el catálogo de requisitos de la modalidad." },
      { id: "revision", titulo: "Revisión del equipo", descripcion: "Con el resultado a la vista, decide si el expediente pasa a formulación." },
    ],
  },
  {
    id: "documento",
    titulo: "Documento técnico",
    descripcion: "El entregable con la estructura de la plantilla de la MGA. Lo redacta Hugo y lo revisa el validador antes que tú.",
    desde: "formulacion",
    piezas: [],
  },
  {
    id: "radicacion",
    titulo: "Radicación",
    descripcion: "Los controles antes de radicar y lo que respondan las entidades",
    desde: "formulacion",
    piezas: [
      { id: "controles", titulo: "Controles de radicación", descripcion: "Lo que se comprueba antes de que una persona declare el proyecto listo para radicar. Aprobar el documento técnico no basta." },
      { id: "observaciones", titulo: "Observaciones", descripcion: "Lo que devolvieron la ART o el ministerio, con su plazo y la respuesta del equipo. Responder guarda una foto del modelo MGA." },
    ],
  },
];

export function carpetaPorId(id: IdCarpeta): CarpetaEscritorio {
  return CARPETAS.find((c) => c.id === id)!;
}

/** Un lugar del escritorio: una carpeta o lo que hay en ella. */
export type UbicacionEscritorio = { carpeta: IdCarpeta; pieza?: string };

export function piezaPorId(carpeta: IdCarpeta, pieza: string | undefined): PiezaEscritorio | null {
  return carpetaPorId(carpeta).piezas.find((p) => p.id === pieza) ?? null;
}

/** Ruta del escritorio del proyecto, de una carpeta o de lo que hay en ella. */
export function rutaEscritorio(proyectoId: string, carpeta?: IdCarpeta, pieza?: string) {
  return ["/proyectos", proyectoId, carpeta, pieza].filter(Boolean).join("/");
}

/** Qué carpeta y qué pieza muestra una ruta del escritorio. Sin carpeta es la entrada. */
export function ubicacionEn(ruta: string): { carpeta: CarpetaEscritorio | null; pieza: PiezaEscritorio | null } {
  const [, , , idCarpeta, idPieza] = ruta.split("/");
  const carpeta = CARPETAS.find((c) => c.id === idCarpeta) ?? null;
  return { carpeta, pieza: carpeta?.piezas.find((p) => p.id === idPieza) ?? null };
}

/** Por qué una carpeta todavía no tiene en qué trabajar, o null si el proyecto ya llegó a su etapa. */
export function motivoSinEmpezar(id: IdCarpeta, estado: EstadoProyecto): string | null {
  const { desde } = carpetaPorId(id);
  if (etapaAlcanzada(desde, estado)) return null;
  return desde === "estructuracion"
    ? "Empieza cuando la idea esté aprobada y el proyecto pase a Estructuración."
    : "Empieza cuando el equipo apruebe la evaluación y el proyecto pase a Formulación.";
}
