import { normalizarNombre } from "@/features/expediente/domain/organizar-expediente";
import { esHojaDeCalculo } from "@/lib/hojas-calculo";

/** Lo que hace falta de un documento del expediente para elegirlo. */
export type CandidatoClave = {
  nombre: string;
  mimeType: string;
  referencia?: string | null;
  texto: { estado: string; caracteres?: number | null; huella?: string | null; ficha?: { categoria: string } | null } | null;
};

/** El documento técnico o MGA: el que más describe el proyecto, va primero. */
const TECNICO = /\b(mga|dts|documento ?tecnico)\b/;

/**
 * Otros nombres que delatan un documento que ya describe el proyecto: la
 * justificación, el perfil, el análisis de conveniencia, la ficha de
 * evaluación y el anexo técnico.
 */
const CENTRAL = /\b(justificacion|perfil|formulacion|conveniencia|ficha de evaluacion|componente ?tecnico|anexo ?tecnico)\b/;

/** Cuánto aporta un documento al perfil antes de consultar nada. Cero: se consulta con herramientas. */
function puntaje(d: CandidatoClave): number {
  const nombre = normalizarNombre(d.nombre);
  if (TECNICO.test(nombre)) return 4;
  if (CENTRAL.test(nombre)) return 3;
  const categoria = d.texto?.ficha?.categoria;
  if (categoria === "Documentos técnicos") return 2;
  if (categoria === "Presupuestos y cronogramas") return 1;
  return 0;
}

/** El nombre sin lo que distingue una versión de otra: "ok", "final", "v2", "(2)", la extensión y los números. */
function nombreBase(nombre: string): string {
  return normalizarNombre(nombre.replace(/\.[a-z0-9]+$/i, ""))
    .split(" ")
    .filter((p) => !/^(ok|final|definitivo|copia|v?\d+)$/.test(p))
    .join(" ");
}

/** Otra versión del mismo documento: mismo nombre base y casi el mismo largo. */
function esVariante(a: { nombre: string; largo: number }, b: { nombre: string; largo: number }): boolean {
  return nombreBase(a.nombre) === nombreBase(b.nombre) && Math.abs(a.largo - b.largo) <= Math.max(a.largo, b.largo) * 0.05;
}

/**
 * Los documentos que el ideador recibe completos, hasta `maxCaracteres` en
 * total: los que describen el proyecto, de los más centrales a los menos y,
 * entre iguales, los más cortos primero para que quepan más. Las hojas de
 * cálculo no entran (sus tablas se consultan con las herramientas), ni las
 * copias de la biblioteca, ni un texto repetido, ni otra versión casi igual
 * de uno ya elegido. El resto del expediente lo
 * ve en el inventario y lo consulta con herramientas.
 */
export function documentosClave<D extends CandidatoClave>(documentos: readonly D[], maxCaracteres: number): D[] {
  const vistos = new Set<string>();
  const candidatos = documentos
    .map((d, i) => ({ d, i, puntos: puntaje(d), largo: d.texto?.caracteres ?? 0 }))
    .filter(({ d, puntos, largo }) =>
      puntos > 0 && largo > 0 && d.texto?.estado === "texto" && !d.referencia && !esHojaDeCalculo(d.mimeType, d.nombre))
    .sort((a, b) => b.puntos - a.puntos || a.largo - b.largo || a.i - b.i);
  const elegidos: { d: D; nombre: string; largo: number }[] = [];
  let usados = 0;
  for (const { d, largo } of candidatos) {
    const huella = d.texto?.huella;
    if (huella && vistos.has(huella)) continue;
    if (usados + largo > maxCaracteres) continue;
    if (elegidos.some((e) => esVariante(e, { nombre: d.nombre, largo }))) continue;
    if (huella) vistos.add(huella);
    usados += largo;
    elegidos.push({ d, nombre: d.nombre, largo });
  }
  return elegidos.map((e) => e.d);
}
