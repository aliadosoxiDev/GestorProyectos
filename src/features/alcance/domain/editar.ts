import type { ActivoAlcance } from "@/db/schema";
import { claveEncabezado } from "@/lib/libros";

/** Un cambio puntual que decidió el equipo, sin un libro de por medio. */
export type EdicionAlcance = {
  sacarMunicipios: string[];
  sacarCodigos: string[];
  sacarComponentes: { codigo: string; componente: string }[];
  ponerCantidades: { codigo: string; componente: string; cantidad: number | null; porConfirmar: boolean }[];
};

/**
 * Aplica el cambio o dice qué no encontró: un código mal escrito no puede pasar
 * por "nada que cambiar". Un municipio puede estar solo en la ficha, sin sedes.
 */
export function editarAlcance(actual: readonly ActivoAlcance[], e: EdicionAlcance, municipiosFicha: readonly string[]): ActivoAlcance[] | { error: string } {
  const codigos = new Set(actual.map((a) => a.codigo));
  const perdidos = [...e.sacarCodigos, ...e.sacarComponentes.map((x) => x.codigo), ...e.ponerCantidades.map((x) => x.codigo)].filter((c) => !codigos.has(c));
  if (perdidos.length > 0) return { error: `El alcance no tiene estos códigos: ${[...new Set(perdidos)].join(", ")}. Míralos con leerAlcance.` };
  const municipios = new Set([...municipiosFicha, ...actual.map((a) => a.municipio)].map(claveEncabezado));
  const ajenos = e.sacarMunicipios.filter((m) => !municipios.has(claveEncabezado(m)));
  if (ajenos.length > 0) return { error: `Ni la ficha ni el alcance tienen estos municipios: ${ajenos.join(", ")}.` };

  const fueraMunicipios = new Set(e.sacarMunicipios.map(claveEncabezado));
  const fuera = new Set(e.sacarCodigos);
  const activos = actual.filter((a) => !fuera.has(a.codigo) && !fueraMunicipios.has(claveEncabezado(a.municipio))).map((a) => ({ ...a, componentes: [...a.componentes] }));
  const porCodigo = new Map(activos.map((a) => [a.codigo, a]));

  for (const { codigo, componente } of e.sacarComponentes) {
    const a = porCodigo.get(codigo);
    if (!a) continue;
    const quedan = a.componentes.filter((c) => claveEncabezado(c.nombre) !== claveEncabezado(componente));
    if (quedan.length === a.componentes.length) return { error: `${a.nombre} no tiene el componente ${componente}.` };
    a.componentes = quedan;
  }
  for (const { codigo, componente, cantidad, porConfirmar } of e.ponerCantidades) {
    const a = porCodigo.get(codigo);
    if (!a) continue;
    const i = a.componentes.findIndex((c) => claveEncabezado(c.nombre) === claveEncabezado(componente));
    const nuevo = { nombre: i < 0 ? componente : a.componentes[i].nombre, cantidad, ...(porConfirmar && { porConfirmar: true as const }) };
    if (i < 0) a.componentes.push(nuevo);
    else a.componentes[i] = nuevo;
  }
  return activos;
}
