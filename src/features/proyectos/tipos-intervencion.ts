import type { TipoIntervencion } from "@/db/schema";

/** Nombre y alcance de cada tipo de intervención, para elegirlo al crear el proyecto. */
export const TIPOS_INTERVENCION: Record<TipoIntervencion, { nombre: string; descripcion: string }> = {
  obra: {
    nombre: "Obra",
    descripcion: "Construcción, mejoramiento o ampliación de infraestructura",
  },
  dotacion: {
    nombre: "Dotación",
    descripcion: "Suministro de equipos, mobiliario o tecnología",
  },
  obra_dotacion: {
    nombre: "Obra con dotación",
    descripcion: "Incluye infraestructura y suministros",
  },
};

/** Los tipos en el orden en que se ofrecen. */
export const TIPOS = Object.keys(TIPOS_INTERVENCION) as [TipoIntervencion, ...TipoIntervencion[]];
