import type { ActivoAlcance, CambioAlcance, ComponenteActivo, DiferenciaAlcance } from "@/db/schema";
import { claveEncabezado } from "@/lib/libros";

const ORDEN = new Intl.Collator("es", { numeric: true });

/** El nombre oficial de un municipio aunque el libro lo traiga en mayúsculas o sin tildes. Sin coincidencia, null. */
export function municipioOficial(oficiales: readonly string[]) {
  const porClave = new Map(oficiales.map((m) => [claveEncabezado(m), m]));
  return (valor: string) => porClave.get(claveEncabezado(valor)) ?? null;
}

const mismoTexto = (a: string | null, b: string | null) => claveEncabezado(a) === claveEncabezado(b);

const textoComponente = (c: ComponenteActivo | undefined) => (c ? `${c.cantidad ?? "sin cantidad"}${c.porConfirmar ? ", por confirmar" : ""}` : null);

function camposQueCambian(antes: ActivoAlcance, despues: ActivoAlcance) {
  const campos: { campo: string; antes: string | null; despues: string | null }[] = [];
  const textos = [["Nombre", "nombre"], ["Municipio", "municipio"], ["Institución", "grupo"], ["Concepto", "concepto"], ["Soporte", "soporte"]] as const;
  for (const [campo, k] of textos) if (!mismoTexto(antes[k], despues[k])) campos.push({ campo, antes: antes[k], despues: despues[k] });
  const nombres = [...new Map([...antes.componentes, ...despues.componentes].map((c) => [claveEncabezado(c.nombre), c.nombre])).entries()];
  for (const [clave, campo] of nombres) {
    const de = (a: ActivoAlcance) => textoComponente(a.componentes.find((c) => claveEncabezado(c.nombre) === clave));
    if (de(antes) !== de(despues)) campos.push({ campo, antes: de(antes), despues: de(despues) });
  }
  return campos;
}

/** Qué entra, qué sale y qué cambia, comparado por código. */
export function compararAlcances(antes: readonly ActivoAlcance[], despues: readonly ActivoAlcance[]): Omit<DiferenciaAlcance, "municipios"> {
  const previos = new Map(antes.map((a) => [a.codigo, a]));
  const nuevos = new Set(despues.map((a) => a.codigo));
  return {
    entran: despues.filter((a) => !previos.has(a.codigo)),
    salen: antes.filter((a) => !nuevos.has(a.codigo)).map(({ codigo, nombre, municipio }) => ({ codigo, nombre, municipio })),
    cambian: despues.flatMap((queda) => {
      const previo = previos.get(queda.codigo);
      const campos = previo ? camposQueCambian(previo, queda) : [];
      return campos.length > 0 ? [{ codigo: queda.codigo, nombre: queda.nombre, municipio: queda.municipio, campos, queda }] : [];
    }),
  };
}

/** El alcance con la diferencia aplicada, por municipio y nombre. */
export function aplicarDiferencia(antes: readonly ActivoAlcance[], d: Pick<DiferenciaAlcance, "entran" | "salen" | "cambian">): ActivoAlcance[] {
  const activos = new Map(antes.map((a) => [a.codigo, a]));
  for (const { codigo } of d.salen) activos.delete(codigo);
  for (const { codigo, queda } of d.cambian) activos.set(codigo, queda);
  for (const a of d.entran) activos.set(a.codigo, a);
  return [...activos.values()].sort((a, b) => ORDEN.compare(a.municipio, b.municipio) || ORDEN.compare(a.nombre, b.nombre) || ORDEN.compare(a.codigo, b.codigo));
}

/**
 * Si un cambio propuesto todavía se puede confirmar. Aunque el alcance haya
 * cambiado después, vale mientras aplicarlo haga lo mismo que vio la persona:
 * así se confirman por separado los portátiles y los de escritorio, que vienen
 * en dos libros. El que corrige municipios exige el mismo alcance, porque
 * podría dejar sedes en un municipio que saca.
 */
export function sigueVigente({ diferencia: d, revisionBase }: Pick<CambioAlcance, "diferencia" | "revisionBase">, actual: { activos: readonly ActivoAlcance[]; revision: number }): boolean {
  if (revisionBase === actual.revision) return true;
  if (d.municipios) return false;
  const activos = new Map(actual.activos.map((a) => [a.codigo, a]));
  const texto = (campos: { campo: string; antes: string | null; despues: string | null }[]) => JSON.stringify(campos.map((c) => [c.campo, c.antes, c.despues]));
  return (
    d.entran.every((a) => !activos.has(a.codigo)) &&
    d.salen.every((a) => activos.has(a.codigo)) &&
    d.cambian.every((c) => {
      const previo = activos.get(c.codigo);
      return previo !== undefined && texto(camposQueCambian(previo, c.queda)) === texto(c.campos);
    })
  );
}

export const sinCambios = (d: DiferenciaAlcance) => d.entran.length + d.salen.length + d.cambian.length === 0 && !d.municipios;

export type TotalComponente = { nombre: string; activos: number; cantidad: number; sinCantidad: number; porConfirmar: number };

/** Cuántas sedes y cuántas unidades hay de cada componente. */
export function totalesPorComponente(activos: readonly ActivoAlcance[]): TotalComponente[] {
  const totales = new Map<string, TotalComponente>();
  for (const c of activos.flatMap((a) => a.componentes)) {
    const clave = claveEncabezado(c.nombre);
    const t = totales.get(clave) ?? { nombre: c.nombre, activos: 0, cantidad: 0, sinCantidad: 0, porConfirmar: 0 };
    t.activos++;
    t.cantidad += c.cantidad ?? 0;
    if (c.cantidad === null) t.sinCantidad++;
    if (c.porConfirmar) t.porConfirmar++;
    totales.set(clave, t);
  }
  return [...totales.values()].sort((a, b) => ORDEN.compare(a.nombre, b.nombre));
}

export function porMunicipio(activos: readonly ActivoAlcance[]): { municipio: string; activos: ActivoAlcance[] }[] {
  return [...Map.groupBy(activos, (a) => a.municipio)].map(([municipio, lista]) => ({ municipio, activos: lista })).sort((a, b) => ORDEN.compare(a.municipio, b.municipio));
}

/** Los municipios de la ficha que no tienen ninguna sede en el alcance. Sin sedes cargadas no dice nada. */
export function municipiosSinSedes(municipios: readonly string[], activos: readonly ActivoAlcance[]): string[] {
  const conSedes = new Set(activos.map((a) => claveEncabezado(a.municipio)));
  return activos.length > 0 ? municipios.filter((m) => !conSedes.has(claveEncabezado(m))) : [];
}

/** Cuántas sedes hay con cada valor de un dato. */
export function conteoDe(activos: readonly ActivoAlcance[], dato: "concepto" | "soporte"): { valor: string; activos: number }[] {
  const cuenta = new Map<string, { valor: string; activos: number }>();
  for (const a of activos) {
    const valor = a[dato] ?? "Sin dato";
    const fila = cuenta.get(claveEncabezado(valor)) ?? { valor, activos: 0 };
    fila.activos++;
    cuenta.set(claveEncabezado(valor), fila);
  }
  return [...cuenta.values()].sort((a, b) => b.activos - a.activos);
}

const varios = (n: number, uno: string, muchos: string) => `${n} ${n === 1 ? uno : muchos}`;

/** El cambio en una frase: "Entran 3, salen 9, cambian 27". */
export function resumenDiferencia(d: DiferenciaAlcance): string {
  const partes = [
    d.entran.length && varios(d.entran.length, "entra", "entran"),
    d.salen.length && varios(d.salen.length, "sale", "salen"),
    d.cambian.length && varios(d.cambian.length, "cambia", "cambian"),
  ].filter(Boolean);
  const sedes = partes.length > 0 ? `Sedes o activos: ${partes.join(", ")}.` : "";
  if (!d.municipios) return sedes;
  const { antes, despues } = d.municipios;
  const salen = antes.filter((m) => !despues.includes(m));
  const entran = despues.filter((m) => !antes.includes(m));
  const nombres = [salen.length > 0 && `sale ${salen.join(", ")}`, entran.length > 0 && `entra ${entran.join(", ")}`].filter(Boolean).join(", ");
  return `${sedes} Municipios: de ${antes.length} a ${despues.length}, ${nombres}.`.trim();
}
