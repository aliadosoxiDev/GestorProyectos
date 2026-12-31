import type { TerritorioProyecto } from "@/db/schema";
import { pendienteDelEquipo } from "./accesos-carpeta";
import type { ActividadHugo } from "./actividad-hugo";
import { plazoVencido } from "./plazos";

/** Lo que espera a una persona, lo que pasó su plazo de revisión o lo que Hugo tiene en marcha. */
export type FiltroProyectos = "esperan" | "vencidos" | "hugo";

type Filtrable = Parameters<typeof plazoVencido>[0] & Parameters<typeof pendienteDelEquipo>[0] & { actividadHugo: Pick<ActividadHugo, "estado"> | null };

/** Decide qué cuenta en cada filtro y qué proyectos deja ver: así la cifra y la lista coinciden siempre. */
export function coincideFiltro(p: Filtrable, filtro: FiltroProyectos): boolean {
  switch (filtro) {
    case "esperan":
      return pendienteDelEquipo(p) !== null;
    case "vencidos":
      return plazoVencido(p);
    case "hugo":
      return p.actividadHugo?.estado === "trabajando";
  }
}

const TURNOS: readonly FiltroProyectos[] = ["esperan", "vencidos", "hugo"];

/** Lo que espera a una persona, los plazos vencidos, lo que Hugo trabaja y lo demás, sin cambiar el orden dentro de cada grupo. */
export function ordenarPorAtencion<P extends Filtrable>(proyectos: readonly P[]): P[] {
  const turno = (p: P) => {
    const i = TURNOS.findIndex((filtro) => coincideFiltro(p, filtro));
    return i === -1 ? TURNOS.length : i;
  };
  return proyectos.toSorted((a, b) => turno(a) - turno(b));
}

type Buscable = {
  nombre: string;
  nombreCorto: string | null;
  bpin: string | null;
  idMga: string | null;
  entidad: string | null;
  departamento: string | null;
  municipios: readonly string[];
  otrosTerritorios: readonly TerritorioProyecto[];
};

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** Cada palabra de la consulta aparece en algún dato del proyecto, sin importar tildes, mayúsculas ni orden. */
export function coincideBusqueda(p: Buscable, consulta: string): boolean {
  const datos = [p.nombre, p.nombreCorto, p.bpin, p.idMga, p.entidad, p.departamento, ...p.municipios]
    .concat(p.otrosTerritorios.flatMap((t) => [t.departamento, t.entidad, ...t.municipios]))
    .map((dato) => normalizar(dato ?? ""));
  return normalizar(consulta)
    .split(/\s+/)
    .every((palabra) => datos.some((dato) => dato.includes(palabra)));
}
