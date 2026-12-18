import { claveEncabezado, type TablaAnexo } from "./anexo";

export type Evidencia = { nombre: string; versionId: string; numero: number; codigos: string[]; legible: boolean };

export function columnasSedes(tabla: TablaAnexo) {
  const nombres = tabla.columnas.map(c => claveEncabezado(c).replaceAll("_", " "));
  return {
    municipio: nombres.findIndex(c => /^municipio\b/.test(c)),
    dane: nombres.findIndex(c => /^(codigo )?dane (de (la )?)?sede$|^codigo sede dane$/.test(c)),
    estado: nombres.indexOf("estado documental"),
    uso: nombres.indexOf("habitabilidad"),
    matricula: nombres.indexOf("matricula"),
  };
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
  return { titulos, resumen, totales, referencias, fuentes: [...fuentes], errores: [...errores], municipios: [...grupos.values()].map(g => g.nombre).filter(m => m !== "Sin municipio") };
}
