import { nombreCertificado, type TipoCertificado } from "./catalogo";

/** Un documento que se pide: su ámbito, por qué va y lo que pidió el equipo. */
export type Pedido = { ambito: string; motivo: string | null; indicaciones: string | null };

/**
 * Lo que el equipo pidió para los documentos de un tipo. Si es lo mismo para
 * todos va una vez. Si no, cada petición dice de cuál documento es: un cambio
 * para un municipio no puede pasar a otro.
 */
export function indicacionesDe(tipo: TipoCertificado, pedidos: readonly Pedido[]): string[] {
  const distintas = new Set(pedidos.map((p) => p.indicaciones ?? ""));
  if (distintas.size === 1) {
    const [unica] = distintas;
    return unica ? [`Indicaciones del equipo para ${pedidos.length > 1 ? "estos documentos" : "este documento"}. Si dos se contradicen, vale la última:\n${unica}`] : [];
  }
  return pedidos.flatMap((p) => (p.indicaciones ? [`Indicaciones del equipo solo para ${nombreCertificado(tipo, p.ambito)}. Si dos se contradicen, vale la última:\n${p.indicaciones}`] : []));
}
