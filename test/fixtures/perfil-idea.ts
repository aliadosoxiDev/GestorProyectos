import type { PerfilIdea } from "@/db/schema";

/** Un perfil de idea bien llenado, para pruebas que lo modifican campo a campo. */
export const perfilBase: PerfilIdea = {
  nombre: "Reparación de las sedes educativas oficiales de Pereira",
  resumen: "Se reparan las sedes dañadas por el sismo para restablecer las clases.",
  problema: "Sedes educativas oficiales de Pereira inseguras tras el sismo",
  causas: ["Daño estructural por el sismo", "Falta de recursos municipales"],
  efectos: ["Interrupción de las clases presenciales", "Hacinamiento en las sedes receptoras"],
  poblacion: { descripcion: "Estudiantes de las sedes afectadas", cantidad: null, fuente: null },
  objetivoGeneral: "Restablecer el servicio educativo presencial en las sedes afectadas",
  objetivosEspecificos: ["Reparar el daño estructural", "Financiar la reparación oportuna"],
  alternativa: { descripcion: "Reparación y reforzamiento de las sedes afectadas", productos: ["Sedes reparadas"] },
  localizacion: "Pereira, Risaralda",
  vinculoEmergencia: "Responde al sismo del 10 de agosto de 2026.",
  alineacion: [],
  costoEstimado: { rango: "$5.000 a $8.000 millones", base: "Proyectos similares" },
  clasificacion: {
    modalidad: null,
    lineaInversion: null,
    tipoIntervencion: null,
    tipologia: null,
    fase: null,
    justificacion: "Sin base para clasificar todavía.",
  },
  soportes: [],
  vacios: [],
  fuentes: [{ titulo: "UNGRD", url: "https://ungrd.gov.co", documento: "null", aporta: "Afectación" }],
};
