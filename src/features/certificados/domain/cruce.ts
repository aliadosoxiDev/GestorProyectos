import type { CertificadoRedactado } from "@/db/schema";
import { claveEncabezado, type Hoja, type Valor } from "@/lib/libros";
import { columnaDane } from "./consolidar";
import type { Alcance } from "./catalogo";

const filas = (n: number) => (n === 1 ? "1 fila" : `${n} filas`);

const llena = (v: Valor) => v !== null && v !== undefined && String(v).trim() !== "";

/**
 * Las filas del anexo que generó el plan. El encabezado es la primera fila
 * con dos o más celdas llenas: antes van el título y una fila vacía.
 */
export function filasDelAnexo(hojas: readonly Hoja[]): { columnas: string[]; filas: Valor[][] } | null {
  const todas = hojas[0]?.filas ?? [];
  const i = todas.findIndex((f) => f.filter(llena).length >= 2);
  if (i < 0) return null;
  return { columnas: todas[i].map((v) => String(v ?? "").trim()), filas: todas.slice(i + 1).filter((f) => f.some(llena)) };
}

export type DocumentoCruce = { nombre: string; tipo: string; alcance: Alcance; ambito: string; contenido: CertificadoRedactado };

/** "306 sedes", "1.020 activos": la cifra de sedes o activos que un documento dice en su ficha. */
export const CANTIDAD = /(\d{1,3}(?:\.\d{3})+|\d+)\s+(sedes|activos|predios)\b/i;

/**
 * Cruza el paquete con el anexo en código, sin depender de la lectura del
 * modelo. El anexo tiene una fila por sede o activo, así que:
 * - en un proyecto departamental, cada municipio del anexo tiene el suyo,
 * - un documento de un municipio tiene filas de ese municipio en el anexo,
 * - la cantidad de sedes o activos que dice la ficha de un documento es la
 *   del anexo: la de su municipio, o el total en los de todo el proyecto.
 */
export function cruzarConAnexo(anexo: { columnas: readonly string[]; filas: readonly (readonly Valor[])[] }, documentos: readonly DocumentoCruce[], departamental = false): string[] {
  const hallazgos: string[] = [];
  const total = anexo.filas.length;
  const col = anexo.columnas.findIndex((c) => /^municipio\b/.test(claveEncabezado(c)));
  const porMunicipio = new Map<string, { nombre: string; filas: number }>();
  const dane = columnaDane(anexo.columnas);
  if (col >= 0) {
    for (const f of anexo.filas) {
      if (!llena(f[col])) continue;
      const k = claveEncabezado(f[col]);
      const actual = porMunicipio.get(k);
      porMunicipio.set(k, { nombre: actual?.nombre ?? String(f[col]).trim(), filas: (actual?.filas ?? 0) + 1 });
    }

    const alcaldes = new Set(documentos.filter((d) => d.tipo === "alcalde").map((d) => claveEncabezado(d.ambito)));
    if (departamental || alcaldes.size > 0) {
      for (const [k, m] of porMunicipio) {
        if (!alcaldes.has(k)) hallazgos.push(`El anexo tiene ${filas(m.filas)} de ${m.nombre} y el paquete no tiene certificado del alcalde de ${m.nombre}.`);
      }
    }
    for (const d of documentos) {
      if (d.tipo === "alcalde" && dane >= 0) {
        const codigos = new Set(anexo.filas.filter(f => claveEncabezado(f[col]) === claveEncabezado(d.ambito)).map(f => String(f[dane]).trim()));
        const vistos = new Set<string>();
        let incorrectos = 0;
        for (const { tabla } of d.contenido.numerales ?? []) {
          if (!tabla) continue;
          const i = columnaDane(tabla.columnas);
          if (i < 0) continue;
          for (const fila of tabla.filas) {
            if (/^total\b/.test(claveEncabezado(fila[0]))) continue;
            const codigo = String(fila[i] ?? "").trim();
            if (!codigos.has(codigo) || vistos.has(codigo)) incorrectos++;
            vistos.add(codigo);
          }
        }
        const faltan = [...codigos].filter(c => !vistos.has(c));
        if (faltan.length || incorrectos) hallazgos.push(`${d.nombre}. Revisa la tabla de sedes. Faltan ${faltan.length} códigos DANE y hay ${incorrectos} repetidos o ajenos al municipio.`);
      }
      if (d.alcance === "municipio" && !porMunicipio.has(claveEncabezado(d.ambito))) {
        hallazgos.push(`${d.nombre} es de ${d.ambito}, pero el anexo no tiene filas de ese municipio.`);
      }
    }
  }

  for (const d of documentos) {
    const esperado =
      d.alcance === "municipio" ? (col >= 0 ? (porMunicipio.get(claveEncabezado(d.ambito))?.filas ?? null) : null) : d.alcance === "grupo" ? null : total;
    if (esperado === null) continue;
    for (const f of d.contenido.ficha ?? []) {
      if (!/localizaci|sedes|activos|predios/i.test(f.dato) || f.detalle.includes("[")) continue;
      const m = f.detalle.match(CANTIDAD);
      if (!m || Number(m[1].replace(/\./g, "")) === esperado) continue;
      const donde = d.alcance === "municipio" ? ` de ${d.ambito}` : "";
      hallazgos.push(`${d.nombre} dice ${m[0]} en la ficha y el anexo tiene ${filas(esperado)}${donde}.`);
    }
  }
  return hallazgos;
}
