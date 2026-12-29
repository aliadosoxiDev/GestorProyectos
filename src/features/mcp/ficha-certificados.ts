import type { FichaMaestra } from "@/db/schema";

/**
 * La ficha maestra como la lee Claude: todos los datos y las cifras de los
 * cruces, sin los identificadores de versión con que el código sabe si el
 * paquete sigue vigente. Eran más de cien y no le dicen nada.
 */
export function fichaParaLeer({ datos, cruces, pendientes, seleccion, filasAnexo, filtroAnexo, control }: FichaMaestra) {
  return {
    filasAnexo,
    filtroAnexo,
    pendientes,
    seleccion,
    control,
    datos: datos.map(({ campo, valor, fuente, ubicacion }) => ({ campo, valor, fuente, ubicacion })),
    cruces: cruces?.map(({ porMunicipio, unidad, ...c }) => ({
      ...c,
      unidad: unidad.varios,
      porMunicipio: Object.fromEntries(porMunicipio.map((m) => [m.municipio, `${m.conDato} de ${m.activos}${m.suma === null ? "" : `, suma ${m.suma}`}`])),
    })),
  };
}
