import type { Presupuesto } from "@/db/schema";
import type { ModeloMga, ProductoMga } from "@/db/schema/modelos-mga";
import type { ActividadTransversal, CostoProducto, CostosCadena } from "@/features/mga/domain/costos-cadena";
import { calcularPresupuesto, componenteIncompleto, directosIncompletos, equipoIncompleto, partidaIncompleta, type PartidaCalculada } from "./calculo";

/** Los costos transversales del presupuesto como actividades. Uno que no se incluye no sale. */
export function actividadesTransversales(presupuesto: Presupuesto): ActividadTransversal[] {
  const c = calcularPresupuesto(presupuesto);
  const { gerencia, interventoria, polizas, encargoFiduciario: fiducia } = presupuesto;
  const sinDirectos = directosIncompletos(presupuesto);
  const lista: ActividadTransversal[] = [];
  const agregar = (clave: ActividadTransversal["clave"], nombre: string, costo: number, incompleto: boolean) => lista.push({ clave, nombre, costo: incompleto ? null : costo });
  if (gerencia) agregar("gerencia", "Realizar la gerencia del proyecto", c.gerencia!.total, equipoIncompleto(gerencia));
  if (interventoria) agregar("interventoria", "Realizar la interventoría", c.interventoria!.total, equipoIncompleto(interventoria));
  if (polizas) agregar("polizas", "Adquirir las pólizas", c.polizas.total, polizas.valor === null);
  if (fiducia) agregar("fiducia", "Administrar el encargo fiduciario", c.encargoFiduciario, fiducia.valorMensual === null || fiducia.meses === null);
  if (presupuesto.porcentajeContingente > 0) agregar("contingente", "Administrar el rubro contingente", c.contingente, sinDirectos);
  // El gravamen sale del subtotal: con cualquier cifra pendiente tampoco es cierto.
  agregar("gmf", "Reconocer el gravamen a los movimientos financieros", c.gmf, sinDirectos || lista.some((t) => t.costo === null));
  return lista;
}

/**
 * Qué ítems ejecuta cada actividad de un producto. Con una sola actividad son
 * todos. Con varias, los que alguien le puso (`partidaIds`): el código no
 * adivina cuál ejecuta cada uno, y el que no es de ninguna queda en `sinRepartir`.
 */
export function repartirPartidas(producto: ProductoMga, partidas: readonly PartidaCalculada[]) {
  const { actividades } = producto;
  const unica = actividades.length === 1 ? actividades[0].id : null;
  const duenia = new Map(actividades.flatMap((a) => (a.partidaIds ?? []).map((id) => [id, a.id] as const)));
  const porActividad = new Map(actividades.map((a) => [a.id, [] as PartidaCalculada[]]));
  const sinRepartir: PartidaCalculada[] = [];
  for (const p of partidas) {
    const actividad = unica ?? duenia.get(p.id);
    if (actividad) porActividad.get(actividad)!.push(p);
    else if (p.total > 0 || partidaIncompleta(p)) sinRepartir.push(p);
  }
  return { porActividad, sinRepartir };
}

/** Los ítems que una operación pone en una actividad y no están en el presupuesto. */
export function partidasQueNoEstan(operaciones: readonly { op: string; partidaIds?: string[] | null }[], presupuesto: Presupuesto | null): string[] {
  const ids = new Set(presupuesto?.componentes.flatMap((c) => c.partidas.map((p) => p.id)));
  return operaciones.flatMap((o) => o.partidaIds ?? []).filter((id) => !ids.has(id));
}

/**
 * Reparte el presupuesto en la cadena de valor como en la MGA: cada producto
 * cuesta su componente, con el AIU de su obra como una actividad más, y el principal lleva además los costos transversales
 * como actividades, de modo que los productos suman el total del proyecto.
 *
 * El principal es el que eligió el equipo o, si no ha elegido, el del
 * componente más costoso. Si dos productos comparten un componente, no se
 * sabe cuánto es de cada uno: los dos quedan sin costo.
 */
export function costosDeCadena(modelo: ModeloMga, presupuesto: Presupuesto): CostosCadena {
  const { productos } = modelo.preparacion;
  const calculado = calcularPresupuesto(presupuesto);
  const subtotales = new Map(calculado.componentes.map((c) => [c.id, c.subtotal]));
  const partidasDe = new Map(calculado.componentes.map((c) => [c.id, c.partidas]));
  const aiuDe = new Map(calculado.componentes.map((c) => [c.id, c.aiu]));
  const conAiu = new Set(presupuesto.componentes.filter((c) => c.partidas.some((p) => p.llevaAiu)).map((c) => c.id));
  const incompletos = new Set(presupuesto.componentes.filter((c) => componenteIncompleto(presupuesto, c)).map((c) => c.id));
  const costeados = productos.filter((p) => p.componenteId !== null && subtotales.has(p.componenteId));
  const subtotalDe = (p: (typeof productos)[number]) => subtotales.get(p.componenteId!)!;

  const masCostoso = costeados.reduce<(typeof productos)[number] | null>((mayor, p) => (mayor === null || subtotalDe(p) > subtotalDe(mayor) ? p : mayor), null);
  const principalId = (productos.find((p) => p.principal) ?? masCostoso)?.id ?? null;
  const transversales = actividadesTransversales(presupuesto);

  const porProducto: Record<string, CostoProducto> = {};
  for (const p of productos) {
    const conComponente = p.componenteId !== null && subtotales.has(p.componenteId);
    const compartido = conComponente && costeados.filter((q) => q.componenteId === p.componenteId).length > 1;
    const sinCosto = compartido || (conComponente && incompletos.has(p.componenteId!));
    const obra: ActividadTransversal[] =
      conComponente && conAiu.has(p.componenteId!)
        ? [{ clave: "aiu", nombre: "Realizar la administración, imprevistos y utilidad de la obra (AIU)", costo: sinCosto ? null : aiuDe.get(p.componenteId!)! }]
        : [];
    const propios = [...obra, ...(p.id === principalId ? transversales : [])];
    // Un producto principal sin componente cuesta solo los transversales, como en algunas MGA.
    const directo = conComponente ? (sinCosto ? null : subtotalDe(p)) : propios.length > 0 ? 0 : null;
    const partes = [directo, ...propios.map((t) => t.costo)];
    const reparto = repartirPartidas(p, conComponente && !compartido ? partidasDe.get(p.componenteId!)! : []);
    porProducto[p.id] = {
      transversales: propios,
      costo: partes.some((x) => x === null) ? null : partes.reduce<number>((a, x) => a + x!, 0),
      actividades: [...reparto.porActividad].map(([id, suyas]) => ({
        id,
        partidaIds: suyas.map((x) => x.id),
        costo: suyas.some(partidaIncompleta) ? null : suyas.reduce((a, x) => a + x.total, 0),
      })),
      sinRepartir: reparto.sinRepartir.map(({ id, concepto }) => ({ id, concepto })),
    };
  }

  const sinUbicar: string[] = [];
  for (const c of presupuesto.componentes) {
    const deC = costeados.filter((p) => p.componenteId === c.id);
    if (deC.length === 0) sinUbicar.push(`el componente ${c.nombre} no tiene producto`);
    if (deC.length > 1) sinUbicar.push(`el componente ${c.nombre} costea ${deC.length} productos y no se sabe cuánto es de cada uno`);
  }
  if (principalId === null) sinUbicar.push("los costos transversales no tienen producto principal");
  return {
    principalId,
    productos: porProducto,
    total: incompletos.size > 0 || transversales.some((t) => t.costo === null) ? null : calculado.total,
    sinUbicar,
  };
}
