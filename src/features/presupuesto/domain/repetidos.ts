import type { PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { TARIFA_IVA } from "./calculo";
import { pesos } from "./pesos";
import { raices } from "./propuesta";

/**
 * Bienes o servicios cobrados aparte que ya trae el precio de otro ítem. En
 * Córdoba, Hugo advertía que el paquete incluía la formación y aun así sumaba
 * la de otro proveedor: $1.058 millones de más. El modelo dice cuáles son en
 * una pregunta aparte (`server/revisar-repetidos.ts`) y aquí se quitan.
 */
/** `probado`: lo demuestra el desglose de la oferta, no solo el modelo. */
export type ParRepetido = { item: string; paquete: string; probado?: boolean };
type Ubicada = { partida: PartidaPresupuesto; componente: string };
export type Repetido = { id: string; concepto: string; paquete: string; valor: number };

const totalDe = (p: PartidaPresupuesto) => (p.valorUnitario ?? 0) * (p.cantidad ?? 1) * (p.aplicaIva ? 1 + TARIFA_IVA : 1);

/** Los ítems que se pueden repetir: con precio y sin AIU. La obra se controla con el AIU del ingeniero. */
export const revisables = (presupuesto: Presupuesto) =>
  presupuesto.componentes.flatMap((c) => c.partidas).filter((p) => p.valorUnitario && !p.llevaAiu);

const ubicadas = (presupuesto: Presupuesto): Ubicada[] => {
  const candidatas = new Set(revisables(presupuesto));
  return presupuesto.componentes.flatMap((c) => c.partidas.filter((p) => candidatas.has(p)).map((partida) => ({ partida, componente: c.nombre })));
};

/** Cómo advierte Hugo que algo se paga dos veces. */
const REPETICION = /duplic|doble (?:conteo|pago|cobro)|dos veces|no debe\p{L}* (?:sumar|pagar|incluir)se/iu;

/** Palabras con que empiezan ítems distintos ("Plan de manejo ambiental", "Plan de manejo de tránsito"): no dicen qué es. */
const GENERICAS = raices("plan manejo gestión sistema servicio proceso suministro instalación adquisición licencia herramienta aplicación");

/**
 * Si el paquete nombra lo que trae: en su concepto o en lo que les falta a las
 * ofertas parciales ("no incluye formación"). Se busca la primera palabra propia del
 * ítem o la de su producto, que es la que dice qué es. Sin esto, el modelo daba
 * la retroexcavadora por incluida en la motoniveladora. También vale que Hugo
 * advierta la repetición en una observación que nombre a los dos.
 */
function loNombra(paquete: Ubicada, item: Ubicada, observaciones: readonly string[]): boolean {
  const principalDe = (n: string): string | undefined => [...raices(n).difference(GENERICAS)][0];
  const texto = raices([paquete.partida.concepto, ...(paquete.partida.cotizaciones ?? []).filter((q) => !q.cumple).map((q) => q.motivo ?? "")].join(" "));
  const nombres = [item.partida.concepto, ...(item.componente === paquete.componente ? [] : [item.componente])];
  const delPaquete = principalDe(paquete.partida.concepto);
  const advertencias = observaciones.filter((o) => REPETICION.test(o)).map(raices).filter((o) => delPaquete !== undefined && o.has(delPaquete));
  return nombres.some((n) => {
    const principal = principalDe(n);
    return principal !== undefined && (texto.has(principal) || advertencias.some((o) => o.has(principal)));
  });
}

/**
 * Quita cada ítem que ya trae un paquete. Solo si el paquete existe, lo nombra,
 * se queda en el presupuesto y cuesta más que lo que incluye: un error del
 * modelo no puede dejar por fuera un bien que sí hay que comprar. El componente se conserva vacío
 * porque es un producto de la ficha.
 */
export function quitarRepetidos(presupuesto: Presupuesto, pares: readonly ParRepetido[], observaciones: readonly string[] = []): { presupuesto: Presupuesto; repetidos: Repetido[] } {
  const porId = new Map(ubicadas(presupuesto).map((u) => [u.partida.id, u]));
  // El modelo a veces marca el paquete como incluido en sí mismo: eso no dice nada.
  const marcados = new Set(pares.filter((p) => p.item !== p.paquete).map((p) => p.item));
  const repetidos = new Map<string, Repetido>();
  for (const { item, paquete, probado } of pares) {
    const parte = porId.get(item);
    const todo = porId.get(paquete);
    if (!parte || !todo || marcados.has(paquete) || totalDe(todo.partida) <= totalDe(parte.partida) || !(probado || loNombra(todo, parte, observaciones))) continue;
    repetidos.set(item, { id: item, concepto: parte.partida.concepto, paquete: todo.partida.concepto, valor: totalDe(parte.partida) });
  }
  if (repetidos.size === 0) return { presupuesto, repetidos: [] };
  return {
    presupuesto: { ...presupuesto, componentes: presupuesto.componentes.map((c) => ({ ...c, partidas: c.partidas.filter((p) => !repetidos.has(p.id)) })) },
    repetidos: [...repetidos.values()],
  };
}

const corto = (concepto: string) => concepto.split(/[,(]/)[0].trim();

export function observacionRepetidos(repetidos: readonly Repetido[]): string[] {
  return repetidos.map(
    ({ concepto, paquete, valor }) =>
      `"${corto(concepto)}" no se suma porque ya viene en el precio de "${corto(paquete)}". Aparte serían ${pesos(valor)}. Si se va a contratar por separado, agrégalo como ítem.`,
  );
}

/**
 * Lo que sigue en el presupuesto aunque otro ítem más caro lo nombra. El modelo
 * no siempre lo ve, y nombrarlo no prueba que lo traiga: se avisa y no se quita.
 */
export function observacionPosiblesRepetidos(presupuesto: Presupuesto, observaciones: readonly string[] = []): string[] {
  const todas = ubicadas(presupuesto);
  return todas.flatMap((item) => {
    const paquete = todas.find((x) => x !== item && totalDe(x.partida) > totalDe(item.partida) && loNombra(x, item, observaciones));
    return paquete
      ? [`"${corto(item.partida.concepto)}" puede estar contado dos veces: "${corto(paquete.partida.concepto)}" parece traerlo. Son ${pesos(totalDe(item.partida))}. Revisa si ya viene en ese precio.`]
      : [];
  });
}
