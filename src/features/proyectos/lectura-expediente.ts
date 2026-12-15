import { municipiosDe, NOMBRES_DEPARTAMENTOS } from "@/features/catalogos/divipola";
import { FASES } from "@/features/catalogos/fases";
import { LINEAS_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { OPCIONES } from "@/features/catalogos/opciones-vinculacion";
import { TIPOLOGIAS_IDS } from "@/features/catalogos/tipologias";
import { TIPOS } from "@/features/catalogos/tipos-intervencion";

/**
 * Lo que Hugo puede llenar del formulario de nuevo proyecto leyendo el
 * expediente, en el orden en que lo escribe: primero lo que sale literal de
 * los documentos y al final la clasificación, que se deduce de lo anterior.
 * El orden importa: un campo se da por terminado cuando el modelo empieza el
 * siguiente.
 */
export const CAMPOS_LECTURA = [
  "nombre",
  "bpin",
  "descripcion",
  "departamento",
  "municipios",
  "entidad",
  "contribuyente",
  "modalidad",
  "opcion",
  "fase",
  "lineaInversion",
  "tipoIntervencion",
  "tipologia",
] as const;

export type CampoLectura = (typeof CAMPOS_LECTURA)[number];

/** Valor ya normalizado de un campo: los municipios son una lista, el resto texto o un valor de catálogo. */
export type ValorLectura = string | string[];

/** Líneas NDJSON que manda `POST /api/proyectos/leer-expediente`. */
export type EventoLectura =
  | { tipo: "leyendo"; archivo: string; indice: number; total: number }
  | { tipo: "sin-texto"; archivo: string }
  | { tipo: "analizando" }
  | { tipo: "campo"; campo: CampoLectura; valor: ValorLectura; fuente: string | null }
  | { tipo: "fin"; dudas: string[] }
  | { tipo: "error"; mensaje: string };

/** Minúsculas sin tildes ni signos, para comparar nombres escritos de otra forma. */
export function claveComparacion(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * El valor de `opciones` que corresponde a `texto`: igual sin tildes, o el
 * único que empieza o termina por él ("Valle" → "Valle del Cauca", "Tumaco"
 * → "San Andrés de Tumaco").
 */
export function buscarOpcion(opciones: readonly string[], texto: string): string | null {
  const clave = claveComparacion(texto);
  if (!clave) return null;
  const exacta = opciones.find((o) => claveComparacion(o) === clave);
  if (exacta) return exacta;
  const parciales = opciones.filter((o) => {
    const c = claveComparacion(o);
    return c.startsWith(`${clave} `) || c.endsWith(` ${clave}`);
  });
  return parciales.length === 1 ? parciales[0]! : null;
}

/** Quita lo que la pantalla no muestra (rayas, punto y coma, interpunto) y los espacios de sobra. */
function textoLimpio(valor: unknown, max: number): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor
    .replace(/\s*[—–;·]\s*/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max)
    .trim();
  return limpio || null;
}

const deCatalogo = (posibles: readonly string[], valor: unknown) =>
  typeof valor === "string" && posibles.includes(valor) ? valor : null;

/**
 * Ajusta lo que escribió el modelo a lo que acepta el formulario: catálogos,
 * DIVIPOLA, largo de los textos y BPIN solo numérico. Null si no sirve.
 * `departamento` es el que ya se normalizó, para buscar ahí los municipios.
 */
export function normalizarCampo(
  campo: CampoLectura,
  valor: unknown,
  { departamento }: { departamento: string | null },
): ValorLectura | null {
  switch (campo) {
    case "modalidad":
      return deCatalogo(MODALIDADES, valor);
    case "opcion":
      return deCatalogo(OPCIONES, valor);
    case "fase":
      return deCatalogo(FASES, valor);
    case "lineaInversion":
      return deCatalogo(LINEAS_INVERSION, valor);
    case "tipoIntervencion":
      return deCatalogo(TIPOS, valor);
    // Que sea de la línea lo revisa el formulario, que es quien tiene la línea final.
    case "tipologia":
      return deCatalogo(TIPOLOGIAS_IDS, valor);
    case "nombre": {
      const nombre = textoLimpio(valor, 300);
      return nombre && nombre.length >= 3 ? nombre : null;
    }
    case "bpin": {
      if (typeof valor !== "string") return null;
      const digitos = valor.replace(/\D/g, "");
      return digitos.length >= 6 && digitos.length <= 20 ? digitos : null;
    }
    case "descripcion": {
      const descripcion = textoLimpio(valor, 5000);
      return descripcion && descripcion.length >= 10 ? descripcion : null;
    }
    case "departamento":
      return typeof valor === "string" ? buscarOpcion(NOMBRES_DEPARTAMENTOS, valor) : null;
    case "municipios": {
      if (!departamento || !Array.isArray(valor)) return null;
      const posibles = municipiosDe(departamento);
      const encontrados = valor
        .filter((m): m is string => typeof m === "string")
        .map((m) => buscarOpcion(posibles, m))
        .filter((m): m is string => m !== null);
      const unicos = [...new Set(encontrados)];
      return unicos.length > 0 ? unicos : null;
    }
    case "entidad": {
      const entidad = textoLimpio(valor, 200);
      return entidad && entidad.length >= 3 ? entidad : null;
    }
    case "contribuyente": {
      const contribuyente = textoLimpio(valor, 200);
      return contribuyente && contribuyente.length >= 2 ? contribuyente : null;
    }
  }
}

/**
 * Campos que el modelo ya terminó de escribir en un objeto parcial y aún no se
 * habían entregado: los que tienen después otro campo ya empezado.
 */
export function camposTerminados(parcial: object | undefined, entregados: ReadonlySet<CampoLectura>): CampoLectura[] {
  if (!parcial) return [];
  const presentes = CAMPOS_LECTURA.map((c) => c in parcial);
  const ultimo = presentes.lastIndexOf(true);
  return CAMPOS_LECTURA.filter((c, i) => i < ultimo && presentes[i] && !entregados.has(c));
}
