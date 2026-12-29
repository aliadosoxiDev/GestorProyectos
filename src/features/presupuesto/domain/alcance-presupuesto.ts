import type { ActivoAlcance, CambioAlcance, ComponentePresupuesto, FuenteCifra, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { porMunicipio, totalesPorComponente, type TotalComponente } from "@/features/alcance/domain/alcance";
import { cambiaCobertura, DATOS_DE_LA_VISITA } from "@/features/alcance/domain/atrasados";
import { claveEncabezado } from "@/lib/libros";

/**
 * Las cantidades que el presupuesto toma del alcance que confirmó el equipo.
 * Hugo solo dice a qué componente del alcance corresponde cada ítem: el total
 * y el reparto por municipio los pone el código.
 */

export type ComponenteDelAlcance = TotalComponente & {
  porMunicipio: { municipio: string; cantidad: number }[];
  /** Cuándo se confirmó el último cambio que toca sus cantidades. ISO, porque viaja entre pasos de Inngest. */
  cambioEn: string | null;
};
export type AlcancePresupuesto = { componentes: ComponenteDelAlcance[] };

type Cambio = Pick<CambioAlcance, "estado" | "diferencia" | "resueltoEn">;

const mismo = (a: string, b: string) => claveEncabezado(a) === claveEncabezado(b);

/** Si el cambio pudo mover la cantidad de un componente. De una sede que sale no se guarda qué recibía: cuenta para todos. */
function tocaComponente({ diferencia: d }: Cambio, nombre: string): boolean {
  return (
    d.salen.length > 0 ||
    d.entran.some((a) => a.componentes.some((c) => mismo(c.nombre, nombre))) ||
    d.cambian.some((c) => c.campos.some((x) => !DATOS_DE_LA_VISITA.has(x.campo) && mismo(x.campo, nombre)))
  );
}

/** Null si el equipo no ha confirmado qué recibe cada sede. */
export function alcanceParaPresupuesto(activos: readonly ActivoAlcance[], cambios: readonly Cambio[]): AlcancePresupuesto | null {
  const totales = totalesPorComponente(activos);
  if (totales.length === 0) return null;
  const confirmados = cambios.filter((c) => c.estado === "confirmado" && c.resueltoEn && cambiaCobertura(c.diferencia));
  const grupos = porMunicipio(activos).map((g) => ({ municipio: g.municipio, totales: totalesPorComponente(g.activos) }));
  return {
    componentes: totales.map((t) => {
      const fechas = confirmados.filter((c) => tocaComponente(c, t.nombre)).map((c) => c.resueltoEn!.getTime());
      return {
        ...t,
        porMunicipio: grupos.flatMap((g) => {
          const cantidad = g.totales.find((x) => mismo(x.nombre, t.nombre))?.cantidad ?? 0;
          return cantidad > 0 ? [{ municipio: g.municipio, cantidad }] : [];
        }),
        cambioEn: fechas.length > 0 ? new Date(Math.max(...fechas)).toISOString() : null,
      };
    }),
  };
}

export const componenteDelAlcance = (alcance: AlcancePresupuesto | null | undefined, nombre: string | null | undefined): ComponenteDelAlcance | null =>
  (nombre && alcance?.componentes.find((c) => mismo(c.nombre, nombre))) || null;

/** Las palabras que dicen qué es algo, sin tildes ni plural: «Computadores portátiles» y «Computador portátil» quedan iguales. */
const palabras = (texto: string) =>
  new Set((texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((p) => p.length > 3).map((p) => p.replace(/(?<=[^aeiou])es$|s$/, "")));

/**
 * El componente del alcance que cuenta un ítem de la propuesta. Si Hugo escribió
 * otro nombre (el del grupo del presupuesto, por ejemplo), se busca en el
 * concepto, y solo vale si coincide con uno.
 */
export function bienDePropuesta(alcance: AlcancePresupuesto | null | undefined, nombre: string | null, concepto: string): ComponenteDelAlcance | null {
  const exacto = componenteDelAlcance(alcance, nombre);
  if (exacto || !nombre || !alcance) return exacto;
  const dichas = palabras(concepto);
  const posibles = alcance.componentes.filter((c) => {
    const suyas = [...palabras(c.nombre)];
    return suyas.length > 0 && suyas.every((p) => dichas.has(p));
  });
  return posibles.length === 1 ? posibles[0] : null;
}

/** Si el total del componente se puede usar: a ninguna sede le falta la cantidad. */
export const conTotal = (c: ComponenteDelAlcance) => c.sinCantidad === 0 && c.cantidad > 0;

/** El ítem con la cantidad del alcance. Lo que el equipo no da por cierto queda como estimado. */
function conCantidad(p: PartidaPresupuesto, c: ComponenteDelAlcance, cantidad = c.cantidad): PartidaPresupuesto {
  return {
    ...p,
    cantidadDesplazada: undefined,
    componenteAlcance: c.nombre,
    cantidad,
    cantidadEstimada: c.porConfirmar > 0,
    // El reparto es del total: una parte del componente no se sabe a dónde va.
    porMunicipio: cantidad === c.cantidad ? c.porMunicipio : undefined,
    fuenteCantidad: { origen: "alcance", referencia: `${c.nombre} en ${c.activos} ${c.activos === 1 ? "sede o activo" : "sedes o activos"}`, fecha: c.cambioEn ? diaEnColombia(new Date(c.cambioEn)) : null },
  };
}

const suma = (ps: readonly PartidaPresupuesto[]) => ps.reduce((s, p) => s + (p.cantidad ?? 0), 0);

type Grupo = "total" | "partes" | "dudoso";

/**
 * Cómo se reparten un componente los ítems que lo cuentan. `partes`: suman el
 * total, como los portátiles de docentes y los de estudiantes. `total`: cada
 * uno va en todas las unidades, como el equipo y su garantía. `dudoso`: poner
 * el total en cada uno podría contar dos veces lo mismo.
 */
function repartoEntre(partidas: readonly PartidaPresupuesto[], c: ComponenteDelAlcance): Grupo {
  if (partidas.length === 1) return "total";
  if (suma(partidas) === c.cantidad) return "partes";
  return new Set(partidas.map((p) => p.cantidad)).size === 1 ? "total" : "dudoso";
}

const porComponente = (partidas: readonly PartidaPresupuesto[], alcance: AlcancePresupuesto) =>
  alcance.componentes.flatMap((c) => {
    const suyas = partidas.filter((p) => p.componenteAlcance && mismo(p.componenteAlcance, c.nombre));
    return suyas.length > 0 ? [{ componente: c, partidas: suyas }] : [];
  });

/** Pone en cada ítem que entrega un componente del alcance la cantidad que confirmó el equipo. */
export function ponerCantidadesDelAlcance(componentes: ComponentePresupuesto[], alcance: AlcancePresupuesto | null): ComponentePresupuesto[] {
  if (!alcance) return componentes;
  const nuevas = new Map(
    porComponente(componentes.flatMap((c) => c.partidas), alcance).flatMap(({ componente, partidas }) => {
      if (!conTotal(componente)) return [];
      const reparto = repartoEntre(partidas, componente);
      if (reparto === "dudoso") return [];
      return partidas.map((p) => [p.id, conCantidad(p, componente, reparto === "partes" ? p.cantidad! : componente.cantidad)] as const);
    }),
  );
  return componentes.map((c) => ({ ...c, partidas: c.partidas.map((p) => nuevas.get(p.id) ?? p) }));
}

/** El día en Colombia de un momento, para compararlo con las ediciones que solo guardan el día. */
const diaEnColombia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(d);

/** Si el equipo escribió la cifra antes del cambio. Con solo el día y el mismo día no se sabe: se respeta al equipo. */
export function escritaAntes(fuente: FuenteCifra, cambioEn: string): boolean {
  if (fuente.en) return new Date(fuente.en) < new Date(cambioEn);
  return fuente.fecha !== null && fuente.fecha < diaEnColombia(new Date(cambioEn));
}

export type CantidadDistinta = { partidas: PartidaPresupuesto[]; componente: ComponenteDelAlcance };

/** Los ítems que cuentan un componente del alcance y llevan otra cantidad. */
export function cantidadesDistintas(presupuesto: Presupuesto, alcance: AlcancePresupuesto | null | undefined): CantidadDistinta[] {
  if (!alcance) return [];
  return porComponente(presupuesto.componentes.flatMap((c) => c.partidas), alcance).flatMap(({ componente, partidas }) => {
    if (!conTotal(componente) || (partidas.length > 1 && suma(partidas) === componente.cantidad)) return [];
    const otras = partidas.filter((p) => p.cantidad !== componente.cantidad);
    return otras.length > 0 ? [{ componente, partidas: otras }] : [];
  });
}

const cifra = (n: number) => n.toLocaleString("es-CO");

/** Lo que el alcance entrega y el presupuesto no tomó, para que el equipo lo vea. */
export function observacionesDelAlcance(presupuesto: Presupuesto, alcance: AlcancePresupuesto | null): string[] {
  if (!alcance) return [];
  const partidas = presupuesto.componentes.flatMap((c) => c.partidas);
  const conItem = new Set(porComponente(partidas, alcance).map((g) => g.componente.nombre));
  const sinItem = alcance.componentes.filter((c) => !conItem.has(c.nombre));
  const sinTotal = alcance.componentes.filter((c) => conItem.has(c.nombre) && !conTotal(c));
  const sinRelacion = partidas.filter((p) => !p.componenteAlcance && p.cantidad !== null).map((p) => `"${p.concepto}"`);
  return [
    ...(sinItem.length > 0 ? [`Ningún ítem cuenta estos componentes del alcance: ${sinItem.map((c) => c.nombre).join(", ")}. Revisa si el presupuesto los debe llevar.`] : []),
    ...(sinTotal.length > 0
      ? [`El alcance no dice cuántas unidades van en todas las sedes de ${sinTotal.map((c) => c.nombre).join(", ")}. Su cantidad no se tomó de ahí. Complétala en la carpeta Alcance y vuelve a armar el presupuesto.`]
      : []),
    ...(sinRelacion.length > 0 && conItem.size > 0 ? [`Estos ítems no están en el alcance y conservan la cantidad de los documentos o de la ficha: ${sinRelacion.join(", ")}.`] : []),
  ];
}

/** El alcance para el presupuestador. Vacío si no hay. */
export function textoAlcancePresupuestador(alcance: AlcancePresupuesto | null): string {
  if (!alcance) return "";
  const lineas = alcance.componentes.map((c) => {
    const dudas = [c.sinCantidad > 0 && `${c.sinCantidad} sedes sin cantidad`, c.porConfirmar > 0 && `${c.porConfirmar} por confirmar`].filter(Boolean).join(", ");
    return `- ${c.nombre}: ${cifra(c.cantidad)} unidades en ${cifra(c.activos)} sedes o activos${dudas ? ` (${dudas})` : ""}`;
  });
  return `=== ALCANCE VIGENTE, CONFIRMADO POR EL EQUIPO ===
Lo que entrega el proyecto hoy. Manda sobre las cantidades de cualquier documento del expediente y de la idea, también sobre las de un presupuesto recibido: pueden ser de un alcance anterior.
${lineas.join("\n")}

- En cada ítem que lleva una unidad por cada unidad de un bien de esta lista, escribe en bienDelAlcance uno de estos nombres, copiado igual: ${alcance.componentes.map((c) => `"${c.nombre}"`).join(", ")}. No escribas ahí el nombre del componente del presupuesto. El código pone la cantidad y el reparto por municipio.
- Vale también para lo que acompaña a cada unidad en un ítem aparte, como la garantía o la licencia de cada equipo. Si varios ítems se dividen las unidades, sus cantidades suman el total del bien.
- Un ítem que se cuenta de otra forma (por mes, por sede, global, un servicio, una obra) lleva bienDelAlcance en null y su cantidad de siempre.
- Lo que está en la ficha o en el expediente y no aparece aquí se presupuesta igual: el equipo puede no haberlo cargado todavía.`;
}
