import type { Cronograma, Presupuesto } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { CatalogosRpc } from "@/db/schema/parametros-evaluacion";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { costosDeCadena, repartirPartidas } from "@/features/presupuesto/domain/costos-cadena";
import { desgloseCuadra, INSUMO_FLETES, INSUMO_IMPREVISTOS, INSUMO_IMPUESTOS, partesDeInsumo } from "./clasificacion";
import { inversionPorAnio } from "./flujo";

/** Está en el catálogo de razones precio cuenta, pero la pantalla de costos de la MGA Web no lo ofrece. */
const INSUMO_QUE_NO_OFRECE = "Transferencias corrientes y de capital";

export type CostoInsumo = { insumo: string; periodo: number; valor: number };
export type ActividadCosteada = { nombre: string; total: number; costos: CostoInsumo[] };
export type CostoPorInsumo = {
  /** Por producto, en el orden del modelo. Null si falta algo: una cadena a medias no suma el presupuesto. */
  productos: { id: string; actividades: ActividadCosteada[] }[] | null;
  /** Una frase por cada cosa. */
  faltan: string[];
};

type Casilla = { productoId: string; actividad: string; nombre: string; insumo: string; periodo: number; pesos: number };

const frase = (texto: string) => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}.`;

/** Hasta tres nombres y cuántos más hay. */
function algunos(nombres: readonly string[]): string {
  const visibles = nombres.slice(0, 3).map((n) => `«${n}»`).join(", ");
  return nombres.length > 3 ? `${visibles} y ${nombres.length - 3} más` : visibles;
}

/**
 * Lo que cuesta cada actividad por insumo y por periodo, como lo pide la MGA
 * Web. Suma el total del presupuesto al centavo.
 *
 * - Un ítem va a la actividad que lo ejecuta (`repartirPartidas`) y a su insumo
 *   o a los de su desglose. Su IVA va a impuestos y su flete, a transporte.
 * - El AIU y los costos transversales son actividades aparte, como en `costosDeCadena`.
 * - Cada costo se reparte entre los periodos como la inversión del flujo
 *   económico (`inversionPorAnio`): así la MGA calcula con las mismas cifras que Hugo.
 *
 * Lo que no se sabe no se reparte: sale en `faltan`.
 */
export function costearPorInsumo({
  modelo,
  presupuesto,
  cronograma,
  catalogos,
}: {
  modelo: ModeloMga;
  presupuesto: Presupuesto;
  cronograma: Cronograma | null;
  catalogos: CatalogosRpc | null;
}): CostoPorInsumo {
  const { productos } = modelo.preparacion;
  const cadena = costosDeCadena(modelo, presupuesto);
  const calculado = calcularPresupuesto(presupuesto);
  const faltan = cadena.sinUbicar.map(frase);
  if (cadena.total === null) faltan.unshift("Al presupuesto le faltan cifras.");
  if (!catalogos) faltan.push("Faltan los parámetros del DNP en Evaluación, para clasificar los insumos.");

  const casillas: Casilla[] = [];
  const periodos = inversionPorAnio(1, cronograma);
  const sinInsumo = new Set<string>();
  const descuadrados: string[] = [];
  const noOfrecidos = new Set<string>();
  const nombreDe = (fila: number | undefined) => catalogos?.insumos.registros.find((r) => r.fila === fila)?.nombre ?? null;

  const agregar = (donde: Pick<Casilla, "productoId" | "actividad" | "nombre">, concepto: string, insumo: string | null, pesos: number) => {
    if (pesos <= 0 || !catalogos) return;
    if (insumo === null) return void sinInsumo.add(concepto);
    if (insumo === INSUMO_QUE_NO_OFRECE) noOfrecidos.add(concepto);
    periodos.forEach((proporcion, periodo) => casillas.push({ ...donde, insumo, periodo, pesos: pesos * proporcion }));
  };
  const clasificado = (clave: string) => nombreDe(modelo.evaluacion.clasificaciones?.find((c) => c.clave === clave)?.fila);

  for (const producto of productos) {
    const costo = cadena.productos[producto.id];
    const componente = calculado.componentes.find((c) => c.id === producto.componenteId);
    // Un principal sin componente lleva solo los costos transversales, y esos son sus actividades.
    if (producto.actividades.length === 0 && (componente || costo.transversales.length === 0)) faltan.push(`El producto «${producto.nombre}» no tiene actividades.`);
    if (!componente) {
      if (producto.actividades.length > 0) faltan.push(`El producto «${producto.nombre}» no tiene componente del presupuesto.`);
    } else if (producto.actividades.length > 0) {
      const { porActividad, sinRepartir } = repartirPartidas(producto, componente.partidas);
      if (sinRepartir.length > 0) {
        faltan.push(`En «${producto.nombre}» falta decir qué actividad ejecuta ${algunos(sinRepartir.map((p) => p.concepto))}.`);
      }
      for (const a of producto.actividades) {
        const partidas = porActividad.get(a.id)!;
        if (!partidas.some((p) => p.total > 0)) {
          // Con ítems sin repartir, ya se dijo arriba qué hacer.
          if (sinRepartir.length === 0) faltan.push(`La actividad «${a.nombre}» no tiene ítems del presupuesto. Ponle los suyos o quítala de la cadena de valor.`);
          continue;
        }
        const donde = { productoId: producto.id, actividad: a.id, nombre: a.nombre };
        for (const p of partidas) {
          const cantidad = p.cantidad ?? 0;
          const base = (p.valorUnitario ?? 0) * cantidad;
          const partes = catalogos && partesDeInsumo(modelo, catalogos, p);
          const desglose = modelo.evaluacion.desgloses?.find((d) => d.partidaId === p.id);
          if (base > 0 && !partes && desglose && !desgloseCuadra(desglose.partes, p.valorUnitario)) descuadrados.push(p.concepto);
          else if (partes) for (const parte of partes) agregar(donde, p.concepto, nombreDe(parte.fila), base * parte.proporcion);
          else agregar(donde, p.concepto, null, base);
          agregar(donde, p.concepto, INSUMO_IMPUESTOS, p.iva * cantidad);
          agregar(donde, p.concepto, INSUMO_FLETES, p.flete);
        }
      }
    }

    for (const t of costo.transversales) {
      const donde = { productoId: producto.id, actividad: t.clave, nombre: t.nombre };
      const poner = (concepto: string, insumo: string | null, pesos: number) => agregar(donde, concepto, insumo, pesos);
      const { aiu, polizas } = calculado;
      if (t.clave === "aiu" && aiu && aiu.total > 0) {
        const parte = componente!.aiu / aiu.total;
        poner("Administración de la obra (AIU)", clasificado("aiu_administracion"), aiu.administracion * parte);
        poner("Imprevistos de la obra (AIU)", INSUMO_IMPREVISTOS, aiu.imprevistos * parte);
        poner("Utilidad de la obra (AIU)", clasificado("aiu_utilidad"), aiu.utilidad * parte);
        poner("IVA de la utilidad", INSUMO_IMPUESTOS, aiu.iva * parte);
      } else if (t.clave === "gerencia" || t.clave === "interventoria") {
        const equipo = calculado[t.clave]!;
        poner(t.clave === "gerencia" ? "Gerencia" : "Interventoría", clasificado(t.clave), equipo.subtotal);
        poner("IVA", INSUMO_IMPUESTOS, equipo.iva);
      } else if (t.clave === "polizas") {
        poner("Pólizas", clasificado("polizas"), polizas.base);
        poner("IVA", INSUMO_IMPUESTOS, polizas.iva);
      } else if (t.clave === "fiducia") poner("Encargo fiduciario", clasificado("fiducia"), calculado.encargoFiduciario);
      else if (t.clave === "contingente") poner("Contingente", INSUMO_IMPREVISTOS, calculado.contingente);
      else if (t.clave === "gmf") poner("Gravamen", INSUMO_IMPUESTOS, calculado.gmf);
    }
  }

  if (sinInsumo.size > 0) faltan.push(`Falta el insumo de ${algunos([...sinInsumo])}. Se elige en Evaluación, o Hugo lo desglosa con el análisis de precios unitarios.`);
  if (descuadrados.length > 0) faltan.push(`El desglose por insumo de ${algunos(descuadrados)} ya no suma su valor unitario.`);
  if (noOfrecidos.size > 0) faltan.push(`La MGA Web no ofrece el insumo ${INSUMO_QUE_NO_OFRECE}. Hay que elegir otro para ${algunos([...noOfrecidos])}.`);
  if (faltan.length > 0) return { productos: null, faltan };

  const costeadas = agrupar(casillas, Math.round(cadena.total! * 100));
  return { productos: productos.map((p) => ({ id: p.id, actividades: costeadas.get(p.id) ?? [] })), faltan: [] };
}

/**
 * Suma las casillas repetidas y las redondea al centavo. Los centavos que
 * sobran van a las que más perdieron al redondear: la suma da `totalCentavos` exacto.
 */
function agrupar(casillas: readonly Casilla[], totalCentavos: number): Map<string, ActividadCosteada[]> {
  const sumadas = new Map<string, Casilla>();
  for (const c of casillas) {
    const clave = JSON.stringify([c.productoId, c.actividad, c.insumo, c.periodo]);
    const previa = sumadas.get(clave);
    if (previa) previa.pesos += c.pesos;
    else sumadas.set(clave, { ...c });
  }
  const filas = [...sumadas.values()].map((c) => ({ ...c, centavos: Math.floor(c.pesos * 100) }));
  const sobran = totalCentavos - filas.reduce((a, f) => a + f.centavos, 0);
  // Nunca sobra más de uno por casilla. Si pasa, una cifra se perdió por el camino y no se entrega.
  if (sobran < 0 || sobran > filas.length) throw new Error("El costo por insumo no suma el presupuesto.");
  const porResto = filas.toSorted((a, b) => b.pesos * 100 - b.centavos - (a.pesos * 100 - a.centavos));
  for (let i = 0; i < sobran; i++) porResto[i].centavos += 1;

  const productos = new Map<string, Map<string, { nombre: string; centavos: number; costos: CostoInsumo[] }>>();
  for (const f of filas) {
    if (f.centavos === 0) continue;
    const actividades = productos.get(f.productoId) ?? new Map();
    productos.set(f.productoId, actividades);
    const actividad = actividades.get(f.actividad) ?? { nombre: f.nombre, centavos: 0, costos: [] };
    actividades.set(f.actividad, actividad);
    actividad.centavos += f.centavos;
    actividad.costos.push({ insumo: f.insumo, periodo: f.periodo, valor: f.centavos / 100 });
  }
  return new Map([...productos].map(([id, as]) => [id, [...as.values()].map(({ nombre, centavos, costos }) => ({ nombre, total: centavos / 100, costos }))]));
}
