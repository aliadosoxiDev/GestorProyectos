import type { PromptBarComando } from "@/components/ui/prompt-bar";

/** Preguntas frecuentes del chat de cartera: botones con el chat vacío y comandos `/` en la barra. */
export const SUGERENCIAS_CARTERA = [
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

/** Los textos del chat de cartera, el de la página de inicio. */
export const TEXTOS_CARTERA = {
  api: "/api/chat",
  sugerencias: SUGERENCIAS_CARTERA,
  // Al empezar todavía no se sabe qué va a consultar.
  leyendo: "Pensando…",
  leyo: "Consultó la biblioteca en",
  sinConsultas: "Pensó durante",
  ariaPregunta: "Pregunta sobre los proyectos",
  placeholder: "Escribe tu pregunta o / para ver sugerencias",
};
