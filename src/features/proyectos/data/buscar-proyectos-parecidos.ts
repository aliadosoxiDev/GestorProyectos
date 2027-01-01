import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { proyectos, type NuevoProyecto } from "@/db/schema";

const VENTANA_REINTENTO_MS = 15 * 60 * 1000;

/** Normaliza texto para comparar nombres sin tildes, puntuación ni mayúsculas. */
export function normalizarNombreProyecto(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Palabras genéricas frecuentes en proyectos de inversión pública que no distinguen un proyecto de otro. */
const PALABRAS_GENERICAS = new Set([
  "mejoramiento",
  "construccion",
  "adecuacion",
  "dotacion",
  "ampliacion",
  "rehabilitacion",
  "mantenimiento",
  "fortalecimiento",
  "implementacion",
  "proyecto",
  "proyectos",
  "programa",
  "municipio",
  "municipios",
  "departamento",
  "departamentos",
  "vereda",
  "veredas",
  "corregimiento",
  "corregimientos",
  "cabecera",
  "municipal",
  "rural",
  "rurales",
  "urbano",
  "urbana",
  "zona",
  "zonas",
  "sector",
  "sectores",
  "sede",
  "sedes",
  "institucion",
  "instituciones",
  "educativa",
  "educativas",
  "comunidad",
  "comunidades",
  "obras",
  "impuestos",
  "fase",
  "para",
  "desde",
  "hacia",
  "entre",
  "sobre",
  "mediante",
  "traves",
  // Departamentos de Colombia (sin tildes) para evitar falsas alarmas por territorio compartido.
  "amazonas", "antioquia", "arauca", "atlantico", "bogota", "bolivar", "boyaca", "caldas",
  "caqueta", "casanare", "cauca", "cesar", "choco", "cordoba", "cundinamarca", "guainia",
  "guaviare", "huila", "guajira", "magdalena", "meta", "narino", "norte", "santander",
  "putumayo", "quindio", "risaralda", "andres", "providencia", "sucre", "tolima", "valle",
  "vaupes", "vichada",
]);

const palabrasSignificativas = (normalizado: string) =>
  normalizado.split(" ").filter((p) => p.length >= 4 && !PALABRAS_GENERICAS.has(p));

function nombresParecidos(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 6 && b.length >= 6 && (a.includes(b) || b.includes(a))) return true;
  const pa = new Set(palabrasSignificativas(a));
  const pb = new Set(palabrasSignificativas(b));
  if (pa.size < 2 || pb.size < 2) return false;
  let comunes = 0;
  for (const p of pa) if (pb.has(p)) comunes++;
  const menor = Math.min(pa.size, pb.size);
  return comunes >= 2 && comunes / menor >= 0.6;
}

const claveMunicipios = (lista: readonly string[] | null | undefined) =>
  [...(lista ?? [])].map(normalizarNombreProyecto).filter(Boolean).sort().join("|");

const textoNorm = (v: string | null | undefined) => normalizarNombreProyecto(v ?? "");

export type ProyectoParecido = {
  id: string;
  nombre: string;
  bpin: string | null;
  idMga: string | null;
  entidad: string | null;
  estado: string;
  creadoPor: string | null;
  createdAt: Date;
  motivos: string[];
};

type FilaProyecto = {
  id: string;
  nombre: string;
  bpin: string | null;
  idMga: string | null;
  entidad: string | null;
  departamento: string | null;
  municipios: string[];
  estado: string;
  creadoPor: string | null;
  createdAt: Date;
};

function prioridadMotivos(motivos: readonly string[]): number {
  if (motivos.includes("mismo BPIN") || motivos.includes("mismo ID MGA")) return 0;
  if (motivos.includes("mismo nombre")) return 1;
  return 2;
}

function encontrarParecidos(
  filas: readonly FilaProyecto[],
  { nombre, bpin, idMga }: { nombre: string; bpin: string | null; idMga: string | null },
): ProyectoParecido[] {
  const objetivo = normalizarNombreProyecto(nombre);
  const parecidos: ProyectoParecido[] = [];

  for (const f of filas) {
    const motivos: string[] = [];
    if (bpin && f.bpin === bpin) motivos.push("mismo BPIN");
    if (idMga && f.idMga === idMga) motivos.push("mismo ID MGA");
    const norm = normalizarNombreProyecto(f.nombre);
    if (norm === objetivo) motivos.push("mismo nombre");
    else if (nombresParecidos(objetivo, norm)) motivos.push("nombre parecido");
    if (motivos.length > 0) parecidos.push({ ...f, motivos });
  }

  parecidos.sort((a, b) => prioridadMotivos(a.motivos) - prioridadMotivos(b.motivos));
  return parecidos.slice(0, 8);
}

function esMismoPedido(fila: FilaProyecto, valores: NuevoProyecto, objetivo: string, limite: number): boolean {
  if (!valores.creadoPor || fila.creadoPor !== valores.creadoPor) return false;
  if (fila.createdAt.getTime() < limite) return false;
  return (
    normalizarNombreProyecto(fila.nombre) === objetivo &&
    (fila.bpin ?? null) === (valores.bpin ?? null) &&
    (fila.idMga ?? null) === (valores.idMga ?? null) &&
    textoNorm(fila.entidad) === textoNorm(valores.entidad) &&
    textoNorm(fila.departamento) === textoNorm(valores.departamento) &&
    claveMunicipios(fila.municipios) === claveMunicipios(valores.municipios)
  );
}

export type ResultadoCrearProyectoMcp =
  | { estado: "reintento"; proyecto: { id: string; nombre: string; estado: string } }
  | { estado: "parecidos"; parecidos: ProyectoParecido[] }
  | { estado: "creado"; proyecto: { id: string; nombre: string; estado: string } };

/**
 * Crea un proyecto desde MCP bajo un único bloqueo transaccional: busca parecidos
 * dentro de la transacción (evitando duplicados entre dos personas a la vez),
 * reconoce reintentos exactos de la misma persona (incluyendo entidad, departamento
 * y municipios) y prioriza coincidencias por BPIN o ID MGA antes de recortar la lista.
 */
export async function crearProyectoDesdeMcp(
  valores: NuevoProyecto,
  { crearDeTodosModos = false }: { crearDeTodosModos?: boolean } = {},
): Promise<ResultadoCrearProyectoMcp> {
  const objetivo = normalizarNombreProyecto(valores.nombre);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('crear-proyecto-mcp'))`);

    const filas = await tx
      .select({
        id: proyectos.id,
        nombre: proyectos.nombre,
        bpin: proyectos.bpin,
        idMga: proyectos.idMga,
        entidad: proyectos.entidad,
        departamento: proyectos.departamento,
        municipios: proyectos.municipios,
        estado: proyectos.estado,
        creadoPor: proyectos.creadoPor,
        createdAt: proyectos.createdAt,
      })
      .from(proyectos);

    const limite = Date.now() - VENTANA_REINTENTO_MS;
    const reintento = filas.find((f) => esMismoPedido(f, valores, objetivo, limite));
    if (reintento) {
      return { estado: "reintento", proyecto: { id: reintento.id, nombre: reintento.nombre, estado: reintento.estado } };
    }

    if (!crearDeTodosModos) {
      const parecidos = encontrarParecidos(filas, {
        nombre: valores.nombre,
        bpin: valores.bpin ?? null,
        idMga: valores.idMga ?? null,
      });
      if (parecidos.length > 0) return { estado: "parecidos", parecidos };
    }

    const [nuevo] = await tx
      .insert(proyectos)
      .values(valores)
      .returning({ id: proyectos.id, nombre: proyectos.nombre, estado: proyectos.estado });
    return { estado: "creado", proyecto: nuevo };
  });
}
