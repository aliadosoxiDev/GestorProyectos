import type { OrigenProyecto } from "@/db/schema";

/** De dónde viene el proyecto, para elegirlo al crearlo. */
export const ORIGENES_PROYECTO: Record<OrigenProyecto, { nombre: string; descripcion: string }> = {
  propio: {
    nombre: "Propio",
    descripcion: "Lo idea y lo estructura Aliados Oxi",
  },
  externo: {
    nombre: "Externo",
    descripcion: "Llega formulado por una gobernación, una alcaldía u otro tercero y se ajusta al mecanismo",
  },
};

/** Los orígenes en el orden en que se ofrecen. */
export const ORIGENES = Object.keys(ORIGENES_PROYECTO) as [OrigenProyecto, ...OrigenProyecto[]];

/** El origen como lo leen los modelos. Null en proyectos creados antes de pedirlo. */
export function textoOrigen(origen: OrigenProyecto | null, formuladoPor: string | null): string | null {
  if (origen === "propio") return "propio de Aliados Oxi";
  if (origen === "externo") return formuladoPor ? `externo, lo formuló ${formuladoPor}` : "externo, llegó formulado por un tercero";
  return null;
}
