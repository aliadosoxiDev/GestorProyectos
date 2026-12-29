import { claveEncabezado } from "@/lib/libros";
import { type TablaAnexo } from "./anexo";

export type Evidencia = { nombre: string; versionId: string; numero: number; codigos: string[]; legible: boolean };

export function columnaDane(columnas: readonly string[]) {
  return columnas.findIndex(c => /^(codigo )?dane( de( la)?)? sede( educativa)?$|^codigo sede dane$|^dane anterior$/.test(claveEncabezado(c).replaceAll("_", " ")));
}

export function columnasSedes(tabla: { columnas: readonly string[] }) {
  const nombres = tabla.columnas.map(c => claveEncabezado(c).replaceAll("_", " "));
  return {
    municipio: nombres.findIndex(c => /^municipio\b/.test(c)),
    dane: columnaDane(nombres),
    estado: nombres.indexOf("estado documental"),
    uso: nombres.indexOf("habitabilidad"),
    matricula: nombres.indexOf("matricula"),
  };
}

const ETNICA = /\b(indigenas?|interculturales|intercultural|etnoeducativ[oa]s?|resguardos?|cabildos?|em?bera|afrodescendientes?|afrocolombian[oa]s?|palenquer[oa]s?|consejo comunitario)\b/;

/**
 * Las sedes de instituciones que por su nombre son indígenas o
 * etnoeducativas, por municipio. No prueba que el proyecto esté en territorio
 * étnico: basta para que el certificado se proponga y lo decida el equipo.
 */
export function sedesEtnicas(tabla: { columnas: readonly string[]; filas: readonly (readonly unknown[])[] }) {
  const { municipio, matricula } = columnasSedes(tabla);
  const nombres = tabla.columnas.map((c) => claveEncabezado(c));
  const institucion = nombres.findIndex((c) => /^(nombre (de la |del )?)?(institucion|establecimiento)/.test(c));
  const sede = nombres.findIndex((c) => /^(nombre (de la )?)?sede( educativa)?$/.test(c));
  if (municipio < 0) return [];
  const grupos = new Map<string, { municipio: string; sedes: number; matricula: number; instituciones: Set<string> }>();
  for (const f of tabla.filas) {
    const textos = [institucion, sede].flatMap((i) => (i >= 0 && f[i] ? [String(f[i]).trim().replace(/\s+/g, " ")] : []));
    if (!textos.some((t) => ETNICA.test(claveEncabezado(t)))) continue;
    const nombre = String(f[municipio] ?? "").trim();
    const grupo = grupos.get(claveEncabezado(nombre)) ?? { municipio: nombre, sedes: 0, matricula: 0, instituciones: new Set<string>() };
    grupo.sedes++;
    grupo.matricula += Number(f[matricula]) || 0;
    grupo.instituciones.add(textos[0]);
    grupos.set(claveEncabezado(nombre), grupo);
  }
  return [...grupos.values()].map((g) => ({ ...g, instituciones: [...g.instituciones] }));
}

/** El código identifica una mención en un archivo. La entidad verifica si acredita el daño. */
export function consolidar(tabla: TablaAnexo, pdf: Evidencia[]) {
  const { municipio, dane, estado, uso, matricula } = columnasSedes(tabla);
  const grupos = new Map<string, { nombre: string; valores: number[] }>();
  const sedes = new Map<string, string>();
  const errores = new Set<string>();
  const titulos = ["Municipio", dane >= 0 ? "Sedes" : "Filas"];
  if (estado >= 0) titulos.push("Con soporte", "Por validar", "Sin soporte individual", "Otro estado");
  if (uso >= 0) titulos.push("No habitable", "Uso restringido", "Habitable");
  if (matricula >= 0) titulos.push("Matrícula");
  const totales = titulos.slice(1).map(() => 0);
  for (const f of tabla.filas) {
    const nombre = String(f[municipio] ?? "").trim();
    const k = claveEncabezado(nombre);
    if (!k && municipio >= 0) errores.add("Hay filas sin municipio en el anexo.");
    if (dane >= 0) {
      const codigo = String(f[dane] ?? "").trim();
      if (!/^\d{12}$/.test(codigo)) errores.add("Hay códigos DANE de sede vacíos o inválidos.");
      else if (sedes.has(codigo)) errores.add("Hay códigos DANE de sede repetidos.");
      else sedes.set(codigo, nombre);
    }
    const grupo = grupos.get(k) ?? { nombre: nombre || "Sin municipio", valores: totales.map(() => 0) };
    const valores = [1];
    if (estado >= 0) {
      const e = claveEncabezado(f[estado]);
      const categorias = [["localizado", "con soporte"], ["pendiente de validar", "por validar"], ["no localizado", "sin soporte individual"]];
      const marcas = categorias.map(c => Number(c.includes(e)));
      valores.push(...marcas, Number(!marcas.includes(1)));
    }
    if (uso >= 0) {
      const u = claveEncabezado(f[uso]);
      valores.push(...["no habitable", "uso restringido", "habitable"].map(c => Number(u === c || u.startsWith(c + " "))));
    }
    if (matricula >= 0) {
      const m = String(f[matricula] ?? "").trim();
      if (!/^\d+$/.test(m)) errores.add("Hay matrículas vacías o no enteras. La suma solo incluye valores válidos.");
      valores.push(/^\d+$/.test(m) ? Number(m) : 0);
    }
    valores.forEach((v, i) => {
      grupo.valores[i] += v;
      totales[i] += v;
    });
    grupos.set(k, grupo);
  }
  const resumen = [...grupos.values()].sort((a,b) => a.nombre.localeCompare(b.nombre, "es")).map(g => [g.nombre, ...g.valores]);
  const fuentes = new Set<string>();
  const referencias: string[][] = [];
  for (const doc of pdf) {
    for (const codigo of new Set(doc.codigos)) {
      if (!sedes.has(codigo)) continue;
      fuentes.add(doc.versionId);
      referencias.push([codigo, sedes.get(codigo)!, doc.nombre, String(doc.numero)]);
    }
  }
  const mencionesPdf = fuentes.size;
  const avisos: string[] = [];
  const soporte = tabla.columnas.findIndex(c => /^(soporte principal|evidencia principal|documento de soporte)$/.test(claveEncabezado(c)));
  const porNombre = new Map<string, Evidencia[]>();
  for (const doc of pdf) {
    const id = doc.nombre.match(/^(D[0-9]+)(?=\b)/i)?.[1].toUpperCase();
    if (id) porNombre.set(id, [...(porNombre.get(id) ?? []), doc]);
  }
  let sinArchivo = 0;
  const enlaces: string[][] = [];
  for (const f of tabla.filas) {
    const id = String(f[soporte] ?? "").trim().match(/^(D[0-9]+)\b/i)?.[1].toUpperCase();
    if (!id || dane < 0) continue;
    const candidatos = porNombre.get(id) ?? [];
    const doc = candidatos.length === 1 ? candidatos[0] : null;
    if (doc) fuentes.add(doc.versionId);
    else sinArchivo++;
    enlaces.push([String(f[dane]), String(f[municipio] ?? ""), id, doc?.nombre ?? (candidatos.length ? "Nombre ambiguo" : "Sin coincidencia"), doc ? String(doc.numero) : ""]);
  }
  if (enlaces.length) avisos.push(`Se identificaron por nombre ${enlaces.length - sinArchivo} de ${enlaces.length} soportes principales. Verifica el contenido y las referencias sin coincidencia única.`);
  const geo = tabla.columnas.flatMap((c,i) => /^(geo[r]+eferenciacion|coordenadas|latitud|longitud)/.test(claveEncabezado(c)) ? [i] : []);
  const incompletas = tabla.filas.filter(f => geo.some(i => Number(f[i]) === 0 || /^0(?:[.,]0+)?[, ]+0$/.test(claveEncabezado(f[i]))));
  if (incompletas.length) avisos.push(`Revisa ${incompletas.length} filas con coordenadas vacías o en cero. Códigos o filas de ejemplo: ${incompletas.slice(0,6).map(f => f[dane] ?? f[0]).join(", ")}.`);
  return { mencionesPdf, avisos, enlaces, titulos, resumen, totales, referencias, fuentes: [...fuentes], errores: [...errores], municipios: [...grupos.values()].map(g => g.nombre).filter(m => m !== "Sin municipio") };
}
