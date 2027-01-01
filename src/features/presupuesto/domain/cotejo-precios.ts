import type { PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { TARIFA_IVA } from "./calculo";
import { citaDelExpediente } from "./cita-expediente";
import { esColombiaCompra, esPromedio } from "./cotizaciones";
import { pesos } from "./pesos";
import type { PropuestaPresupuesto } from "./propuesta";
import type { ParRepetido } from "./repetidos";

/**
 * Coteja los precios que copia Hugo con el texto de los documentos. Se le
 * pide el precio impreso, y aun así a veces le quita el IVA antes de darlo
 * (el código se lo quitaba otra vez) o lee 19.274.567 como 19.275.
 */

type Textos = readonly { nombre: string; texto: string | null }[];
type Iva = PropuestaPresupuesto["componentes"][number]["partidas"][number]["iva"];
type Precio = { valorUnitario: number; iva: Iva };

const FACTOR = 1 + TARIFA_IVA;
export const IVA_INCLUIDO = /(?<!no\s)inclu\p{L}*\s+(?:el\s+)?iva|iva\s+(?:\(?19\s*%\)?\s+)?inclu/iu;

/** Las cifras de mil o más de un texto. */
const cifrasDe = (texto: string) =>
  (texto.match(/\d{1,3}(?:[.,']\d{3})+(?!\d)|\d{4,}/g) ?? []).map((c) => Number(c.replace(/\D/g, "")));

/** Los renglones de los documentos que cita una referencia. Null si ninguno tiene texto. */
function lineasCitadas(referencia: string | null, textos: Textos): string[] | null {
  const citados = textos.filter((t) => t.texto && citaDelExpediente([t.nombre])(referencia));
  return citados.length ? citados.flatMap((t) => t.texto!.split("\n")) : null;
}

/**
 * El documento de un precio que Hugo dio sin decir de dónde sale: el único que
 * trae esa cifra. Con dos o más no se sabe cuál es, y queda sin documento.
 */
function documentoDe(valor: number, referencia: string | null, textos: Textos): string | null {
  if (valor < 100_000 || textos.some((t) => citaDelExpediente([t.nombre])(referencia))) return referencia;
  const conLaCifra = textos.filter((t) => t.texto && cifrasDe(t.texto).some((n) => Math.abs(n - valor) <= 1));
  return conLaCifra.length === 1 ? conLaCifra[0].nombre : referencia;
}

/** Cuántos años o entregas puede multiplicar el total de una fila: una licencia de cuatro años trae unitario, total anual y total. */
const MAX_PERIODOS = 10;

/**
 * Si el valor es el total de una fila y no su unitario. La misma fila lo
 * prueba: trae la cantidad y otro valor que por ella, y por los años si los
 * hay, da el total. Sin esto, 378 licencias de $74.088.000 cada una.
 */
function esTotalDeFila(valor: number, cantidad: number | null, lineas: string[]): boolean {
  if (cantidad === null || !Number.isInteger(cantidad) || cantidad < 2) return false;
  const conMiles = String(cantidad).replace(/\B(?=(\d{3})+$)/g, "[.,]?");
  const laCantidad = new RegExp(`(?<![\\d.,])${conMiles}(?![\\d]|[.,]\\d{3})`);
  return lineas.some((linea) => {
    const cifras = cifrasDe(linea);
    if (!cifras.some((n) => Math.abs(n - valor) <= 1) || !laCantidad.test(linea)) return false;
    return cifras.some((u) => {
      const periodos = valor / (u * cantidad);
      return u < valor && periodos > 0.99 && periodos <= MAX_PERIODOS + 0.01 && Math.abs(valor - u * cantidad * Math.round(periodos)) <= cantidad;
    });
  });
}

/** El precio como lo trae el documento, y si se pudo comprobar. */
function cotejar(precio: Precio, cantidad: number | null, lineas: string[]): Precio & { comprobado: boolean } {
  const hallado = cotejarImpreso(precio, cantidad, lineas);
  return esTotalDeFila(hallado.valorUnitario, cantidad, lineas) ? { ...hallado, valorUnitario: hallado.valorUnitario / cantidad! } : hallado;
}

function cotejarImpreso({ valorUnitario: valor, iva }: Precio, cantidad: number | null, lineas: string[]): Precio & { comprobado: boolean } {
  const todas = lineas.flatMap((texto) => cifrasDe(texto).map((n) => ({ n, texto })));
  const buscar = (v: number, margen = 1) => todas.find((c) => Math.abs(c.n - v) <= margen);
  // Lo dice el renglón del precio: "$ 534.250.000 INCLUIDO IVA (19%)". O sus cifras: un cuadro trae el valor, su IVA y la suma.
  const conPalabras = (c: { n: number; texto: string }): Iva => {
    if (IVA_INCLUIDO.test(c.texto)) return "incluido";
    const fila = cifrasDe(c.texto);
    const trae = (v: number) => fila.some((n) => Math.abs(n - v) <= 1);
    return iva === "incluido" && trae(c.n * TARIFA_IVA) && trae(c.n * FACTOR) ? "aparte" : iva;
  };

  const impreso = buscar(valor);
  if (impreso) return { valorUnitario: valor, iva: conPalabras(impreso), comprobado: true };
  // Una oferta puede traer solo el total de la fila.
  const enTotal = (v: number) => cantidad !== null && cantidad > 1 && !!buscar(v * cantidad, cantidad);
  if (enTotal(valor)) return { valorUnitario: valor, iva, comprobado: true };

  const conIva = buscar(valor * FACTOR, 2);
  if (iva !== "no_paga" && conIva) return { valorUnitario: conIva.n, iva: conPalabras(conIva), comprobado: true };
  if (iva !== "no_paga" && enTotal(valor * FACTOR)) return { valorUnitario: valor * FACTOR, iva: "incluido", comprobado: true };

  // Perdió los miles: solo si una única cifra del documento lo explica.
  if (valor < 1_000_000) {
    const enMiles = (v: number) => [...new Set(todas.filter((c) => c.n >= 1_000_000 && Math.abs(c.n / 1000 - v) <= 1).map((c) => c.n))];
    const halladas = [...new Set([...enMiles(valor), ...(iva === "no_paga" ? [] : enMiles(valor * FACTOR))])];
    if (halladas.length === 1) return { valorUnitario: halladas[0], iva: conPalabras(buscar(halladas[0])!), comprobado: true };
  }
  return { valorUnitario: valor, iva, comprobado: false };
}

const SIN_COMPROBAR = "Su precio no aparece así en el documento";

/** La propuesta con los precios como están en los documentos. Una cotización sin comprobar no le gana a una comprobada. */
export function cotejarPrecios(propuesta: PropuestaPresupuesto, textos: Textos): PropuestaPresupuesto {
  return {
    ...propuesta,
    componentes: propuesta.componentes.map((c) => ({
      ...c,
      partidas: c.partidas.map((p) => {
        // La obra con AIU va a costo directo, y su total por capítulo es una suma.
        if (p.llevaAiu) return p;
        const referenciaPrecio = p.valorUnitario === null ? p.referenciaPrecio : documentoDe(p.valorUnitario, p.referenciaPrecio, textos);
        const delItem = p.valorUnitario === null ? null : lineasCitadas(referenciaPrecio, textos);
        const propio = delItem ? cotejar({ valorUnitario: p.valorUnitario!, iva: p.iva }, p.cantidad, delItem) : null;
        const cotizaciones = p.cotizaciones.map((original) => {
          const q = { ...original, referencia: documentoDe(original.valorUnitario, original.referencia, textos) ?? "" };
          const lineas = lineasCitadas(q.referencia, textos);
          return lineas ? { ...q, ...cotejar(q, p.cantidad, lineas) } : { ...q, comprobado: true };
        });
        const hayComprobada = cotizaciones.some((q) => q.comprobado && q.alcance === "completo" && !esColombiaCompra(q.proveedor));
        return {
          ...p,
          referenciaPrecio,
          ...(propio && { valorUnitario: propio.valorUnitario, iva: propio.iva }),
          cotizaciones: cotizaciones.map(({ comprobado, ...q }) =>
            // Un tope sin comprobar daría una alerta falsa.
            !comprobado && (hayComprobada || esColombiaCompra(q.proveedor)) && q.alcance === "completo"
              ? { ...q, alcance: "parcial" as const, diferencia: SIN_COMPROBAR }
              : q,
          ),
        };
      }),
    })),
  };
}

/**
 * Los ítems cuyo precio no aparece en el documento que citan, ya cotejados.
 * Hugo dio $16.247.517 citando una oferta de $19.274.567. Puede ser una suma
 * legítima de varias filas, así que se avisa y no se borra.
 */
export function preciosSinComprobar(propuesta: PropuestaPresupuesto, textos: Textos): string[] {
  const comprobado = (precio: Precio, referencia: string | null, cantidad: number | null) => {
    const lineas = lineasCitadas(referencia, textos);
    // Por debajo de mil no se leen cifras del texto.
    return !lineas || precio.valorUnitario < 1000 || cotejar(precio, cantidad, lineas).comprobado;
  };
  return propuesta.componentes.flatMap((c) =>
    c.partidas.filter((p) => {
      if (p.llevaAiu) return false;
      // Con cotizaciones, el precio sale de las completas.
      const completas = p.cotizaciones.filter((q) => q.alcance === "completo" && !esColombiaCompra(q.proveedor));
      if (completas.length > 0) return !completas.some((q) => comprobado(q, q.referencia, p.cantidad));
      return p.valorUnitario !== null && !comprobado({ valorUnitario: p.valorUnitario, iva: p.iva }, p.referenciaPrecio, p.cantidad);
    }).map((p) => p.concepto),
  );
}

export function observacionPreciosSinComprobar(propuesta: PropuestaPresupuesto, textos: Textos): string[] {
  const items = preciosSinComprobar(propuesta, textos);
  return items.length ? [`El precio de ${items.map((i) => `"${i.split(",")[0]}"`).join(", ")} no aparece así en el documento que cita Hugo. Puede ser una suma o un error: revísalo.`] : [];
}

/**
 * Un paquete completo y, además, sus partes de otros proveedores. En Córdoba,
 * Hugo puso el ambiente de Aulas Amigas y también cada equipo y licencia de
 * los que solo cotizaban una parte. Él mismo lo delata: anotó esas ofertas
 * como parciales del paquete. Con una sola parte puede ser otro bien del
 * mismo proveedor, y se deja pasar.
 */
export function paquetesConSusPartes(presupuesto: Presupuesto, textos: Textos): { paquete: string; partes: string[] }[] {
  const partidas = presupuesto.componentes.flatMap((c) => c.partidas).filter((p) => p.valorUnitario && !p.llevaAiu && p.fuentePrecio?.origen === "expediente");
  const citados = (referencia: string | null) => textos.map((t) => t.nombre).filter((n) => citaDelExpediente([n])(referencia));
  return partidas.flatMap((p) => {
    const delPaquete = citados(p.fuentePrecio!.referencia);
    // Un archivo que compila las ofertas de todos no dice de quién es la parte.
    const parciales = new Set(
      (p.cotizaciones ?? []).filter((q) => !q.cumple && q.motivo !== SIN_COMPROBAR).flatMap((q) => citados(q.referencia)).filter((n) => !delPaquete.includes(n)),
    );
    const partes = partidas.filter((x) => {
      if (x === p) return false;
      const suyos = citados(x.fuentePrecio!.referencia);
      // Un promedio cita a varios proveedores: que uno sea parcial del paquete no lo hace su parte.
      return esPromedio(x) ? suyos.length > 0 && suyos.every((n) => parciales.has(n)) : suyos.some((n) => parciales.has(n));
    });
    return partes.length >= 2 ? [{ paquete: p.concepto.split(",")[0], partes: partes.map((x) => x.concepto.split(",")[0]) }] : [];
  });
}

export function observacionPaquetesConSusPartes(presupuesto: Presupuesto, textos: Textos): string[] {
  return paquetesConSusPartes(presupuesto, textos).map(
    ({ paquete, partes }) =>
      `"${paquete}" puede estar contado dos veces: es una oferta completa, y el presupuesto también trae aparte ${partes.map((x) => `"${x}"`).join(", ")}, de proveedores que solo cotizaron una parte. Deja el paquete o sus partes, no ambos.`,
  );
}

/** Renglones alrededor del precio donde se busca el resto del desglose. Más lejos, dos cifras cualesquiera suman lo mismo por azar. */
const RENGLONES_DESGLOSE = 60;

/**
 * Un paquete y una de sus partes cobrados aparte. En Córdoba el ambiente
 * tecnológico ya traía la formación y se sumaba otra vez como ítem. Se sabe
 * por el desglose de la oferta: la parte, con una o dos cifras más del mismo
 * cuadro, da el precio del paquete.
 */
function partesDeOtro(presupuesto: Presupuesto, textos: Textos): { parte: PartidaPresupuesto; paquete: PartidaPresupuesto }[] {
  const partidas = presupuesto.componentes.flatMap((c) => c.partidas).filter((p) => p.valorUnitario && !p.llevaAiu && p.fuentePrecio?.origen === "expediente");
  type Oferta = { valorUnitario: number; aplicaIva: boolean; referencia: string | null };
  const ofertaDe = (p: PartidaPresupuesto): Oferta => ({ valorUnitario: p.valorUnitario!, aplicaIva: p.aplicaIva, referencia: p.fuentePrecio!.referencia });
  const valoresDe = (o: Oferta) => [o.valorUnitario, ...(o.aplicaIva ? [o.valorUnitario * FACTOR] : [])];
  const esParteDe = (parte: Oferta, paquete: Oferta) =>
    textos.some(({ nombre, texto }) => {
      const cita = citaDelExpediente([nombre]);
      if (!texto || !cita(parte.referencia) || !cita(paquete.referencia)) return false;
      const lineas = texto.split("\n").map(cifrasDe);
      return valoresDe(parte).some((b) =>
        lineas.some((fila, i) => {
          if (!fila.some((n) => Math.abs(n - b) <= 1)) return false;
          const cerca = [...new Set(lineas.slice(Math.max(0, i - RENGLONES_DESGLOSE), i + RENGLONES_DESGLOSE + 1).flat())].filter((n) => n >= 100_000);
          return valoresDe(paquete).some((a) => {
            const resto = a - b;
            if (resto < 100_000 || !cerca.some((n) => Math.abs(n - a) <= 2)) return false;
            return cerca.some((x, k) => Math.abs(x - resto) <= 2 || cerca.some((y, m) => m > k && Math.abs(x + y - resto) <= 2));
          });
        }),
      );
    });
  return partidas.flatMap((parte) => {
    // También por sus otras cotizaciones: la formación iba con otro proveedor, y la del paquete quedaba en la lista.
    const paquete = partidas.find((p) => p !== parte && [ofertaDe(parte), ...(parte.cotizaciones ?? [])].some((o) => esParteDe(o, ofertaDe(p))));
    return paquete ? [{ parte, paquete }] : [];
  });
}

/** Las partes que el desglose prueba. El código las quita sin preguntarle al modelo, que no siempre las veía. */
export const partesDelDesglose = (presupuesto: Presupuesto, textos: Textos): ParRepetido[] =>
  partesDeOtro(presupuesto, textos).map(({ parte, paquete }) => ({ item: parte.id, paquete: paquete.id, probado: true }));

export function observacionesDobleConteo(presupuesto: Presupuesto, textos: Textos): string[] {
  return partesDeOtro(presupuesto, textos).map(({ parte, paquete }) => {
    const valor = parte.valorUnitario! * (parte.cantidad ?? 1) * (parte.aplicaIva ? FACTOR : 1);
    return `"${parte.concepto.split(",")[0]}" puede estar contado dos veces: en el desglose de la cotización hace parte del precio de "${paquete.concepto.split(",")[0]}". Son ${pesos(valor)}. Quita uno de los dos.`;
  });
}
