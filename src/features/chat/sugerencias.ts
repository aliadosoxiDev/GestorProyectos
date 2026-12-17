import type { IdEtapa } from "@/features/proyectos/domain/etapas";
import type { PromptBarComando } from "@/components/ui/prompt-bar";

/** Preguntas frecuentes: botones con el chat vacío y comandos `/` en la barra. */
const SUGERENCIAS_PROYECTO = [
  { key: "resumen", name: "/resumen", description: "Resumen en cinco puntos", text: "Resume el proyecto en cinco puntos." },
  {
    key: "financiacion",
    name: "/financiacion",
    description: "Valor total y fuentes",
    text: "¿Cuál es el valor total y cómo se financia?",
  },
  {
    key: "certificados",
    name: "/certificados",
    description: "Certificados y vigencia",
    text: "¿Qué certificados trae el expediente y cuál es su vigencia?",
  },
  {
    key: "inconsistencias",
    name: "/inconsistencias",
    description: "Datos que no coinciden",
    text: "¿Hay datos que no coincidan entre documentos?",
  },
] satisfies PromptBarComando[];

const SUGERENCIAS_SIN_DOCUMENTOS = [
  {
    key: "modalidad",
    name: "/modalidad",
    description: "Modalidad y línea aplicables",
    text: "Según la necesidad y el territorio del proyecto, ¿qué modalidad y línea de inversión aplican?",
  },
  {
    key: "requisitos",
    name: "/requisitos",
    description: "Qué exige el Anexo 1",
    text: "¿Qué requisitos y soportes exige la norma para estructurar este proyecto?",
  },
  {
    key: "planteamiento",
    name: "/planteamiento",
    description: "Analizar problema y alternativa",
    text: "Analicemos el problema central, las causas y la alternativa antes de lanzar la ideación.",
  },
  {
    key: "territorio",
    name: "/territorio",
    description: "Focalización ZOMAC o PDET",
    text: "Verifica si el municipio es ZOMAC o PDET y cómo se sustenta su elegibilidad.",
  },
] satisfies PromptBarComando[];

const SUGERENCIAS_ESTRUCTURACION = [
  {
    key: "faltantes",
    name: "/faltantes",
    description: "Requisitos que faltan",
    text: "¿Qué requisitos faltan o están parciales en la evaluación y qué soporte requiere cada uno?",
  },
  {
    key: "riesgos",
    name: "/riesgos",
    description: "Riesgos detectados",
    text: "Explícame los riesgos detectados en el expediente y cómo mitigarlos.",
  },
  {
    key: "certificados",
    name: "/certificados",
    description: "Certificados y vigencia",
    text: "¿Qué certificados trae el expediente y cuál es su vigencia?",
  },
  {
    key: "inconsistencias",
    name: "/inconsistencias",
    description: "Datos que no coinciden",
    text: "¿Hay datos que no coincidan entre documentos?",
  },
] satisfies PromptBarComando[];

const SUGERENCIAS_FORMULACION = [
  {
    key: "vacios",
    name: "/vacios",
    description: "Datos por confirmar",
    text: "¿Qué datos quedaron por confirmar en el documento técnico y de dónde obtenerlos?",
  },
  {
    key: "observaciones",
    name: "/observaciones",
    description: "Observaciones del validador",
    text: "Resume las observaciones del validador sobre el documento técnico y cómo resolverlas.",
  },
  {
    key: "presupuesto",
    name: "/presupuesto",
    description: "Presupuesto y fuentes",
    text: "Revisa la consistencia de valores, fuentes de financiación y presupuesto del proyecto.",
  },
  {
    key: "resumen",
    name: "/resumen",
    description: "Resumen ejecutivo",
    text: "Resume el documento técnico formulado en cinco puntos clave para revisión.",
  },
] satisfies PromptBarComando[];

const SUGERENCIAS_CARTERA = [
  {
    key: "estado",
    name: "/estado",
    description: "Estado de la cartera",
    text: "Resume el estado de la cartera por columna del tablero.",
  },
  {
    key: "revision",
    name: "/revision",
    description: "Esperan revisión humana",
    text: "¿Qué proyectos esperan revisión humana y qué les falta a cada uno?",
  },
  {
    key: "faltantes",
    name: "/faltantes",
    description: "Requisitos que no se cumplen",
    text: "¿Qué requisitos obligatorios no cumplen los proyectos evaluados?",
  },
  {
    key: "norma",
    name: "/norma",
    description: "Qué exige la norma",
    text: "¿Qué soportes exige la norma para radicar un proyecto por Obras por Impuestos?",
  },
] satisfies PromptBarComando[];

function sugerenciasDeProyecto(etapa: IdEtapa | undefined, tieneDocumentos: boolean) {
  if (!tieneDocumentos) return SUGERENCIAS_SIN_DOCUMENTOS;
  if (etapa === "estructuracion") return SUGERENCIAS_ESTRUCTURACION;
  if (etapa === "formulacion") return SUGERENCIAS_FORMULACION;
  return SUGERENCIAS_PROYECTO;
}

/** Lo que cambia entre el chat de un proyecto y el de cartera. */
export function textosDe(proyectoId: string | null, tieneDocumentos: boolean, etapa?: IdEtapa) {
  if (!proyectoId) {
    return {
      api: "/api/chat",
      sugerencias: SUGERENCIAS_CARTERA,
      // Al empezar todavía no se sabe qué va a consultar.
      leyendo: "Pensando…",
      leyo: "Consultó la biblioteca en",
      sinConsultas: "Pensó durante",
      ariaPregunta: "Pregunta sobre los proyectos",
      placeholder: "Escribe tu pregunta o / para ver sugerencias",
    };
  }
  const sugerencias = sugerenciasDeProyecto(etapa, tieneDocumentos);
  return tieneDocumentos
    ? {
        api: `/api/proyectos/${proyectoId}/chat`,
        sugerencias,
        leyendo: "Leyendo el expediente…",
        leyo: "Leyó el expediente en",
        // El expediente va en el contexto: lo leyó aunque no consultara nada más.
        sinConsultas: "Leyó el expediente en",
        ariaPregunta: "Consulta sobre el expediente",
        placeholder:
          etapa === "formulacion"
            ? "Consulta sobre el documento técnico o el expediente, o usa /"
            : "Escribe tu consulta o / para ver sugerencias",
      }
    : {
        api: `/api/proyectos/${proyectoId}/chat`,
        sugerencias,
        leyendo: "Consultando el proyecto y la norma…",
        leyo: "Consultó proyecto y norma en",
        sinConsultas: "Pensó durante",
        ariaPregunta: "Consulta sobre el proyecto o la normativa",
        placeholder: "Consulta sobre la idea, el territorio o la norma, o usa /",
      };
}
