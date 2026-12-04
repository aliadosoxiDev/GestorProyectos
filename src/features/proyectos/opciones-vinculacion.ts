import type { OpcionVinculacion } from "@/db/schema";

/** Nombre y alcance de cada opción de vinculación, para elegirla al crear el proyecto. */
export const OPCIONES_VINCULACION: Record<OpcionVinculacion, { nombre: string; descripcion: string }> = {
  fiducia: {
    nombre: "Fiducia",
    descripcion: "El contribuyente consigna el impuesto en un encargo fiduciario que paga el proyecto",
  },
  convenio: {
    nombre: "Convenio",
    descripcion: "El contribuyente ejecuta el proyecto por convenio con la entidad nacional competente",
  },
};

/** Las opciones en el orden en que se ofrecen. */
export const OPCIONES = Object.keys(OPCIONES_VINCULACION) as [OpcionVinculacion, ...OpcionVinculacion[]];
