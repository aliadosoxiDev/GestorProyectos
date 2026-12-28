import type { TerritorioProyecto } from "@/db/schema";
import { municipiosDe, NOMBRES_DEPARTAMENTOS } from "@/features/catalogos/divipola";
import { FASES } from "@/features/catalogos/fases";
import { LINEAS_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { OPCIONES } from "@/features/catalogos/opciones-vinculacion";
import { TIPOLOGIAS_IDS } from "@/features/catalogos/tipologias";
import { TIPOS } from "@/features/catalogos/tipos-intervencion";
import { MIME_CAPA } from "@/lib/capas-mapa";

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
  "otrosTerritorios",
  "contribuyente",
  "modalidad",
  "opcion",
  "fase",
  "lineaInversion",
  "tipoIntervencion",
  "tipologia",
] as const;

export type CampoLectura = (typeof CAMPOS_LECTURA)[number];

/** Valor ya normalizado de un campo: los municipios y los otros territorios son listas, el resto texto o un valor de catálogo. */
export type ValorLectura = string | string[] | TerritorioProyecto[];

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
function textoLimpio(valor: unknown, max?: number): string | null {
  if (typeof valor !== "string") return null;
  const normalizado = valor
    .replace(/\s*[—–;·]\s*/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const limpio = max === undefined ? normalizado : normalizado.slice(0, max).trim();
  return limpio || null;
}

const deCatalogo = (posibles: readonly string[], valor: unknown) =>
  typeof valor === "string" && posibles.includes(valor) ? valor : null;

/** Entidades del orden nacional: presentan o aprueban el proyecto, pero no son la entidad territorial que lo recibe. */
const ENTIDAD_NACIONAL =
  /^(la )?(ministerio|min(educacion|transporte|salud|vivienda|agricultura|ambiente|interior|tic|energia|cultura|deporte)|agencia (de renovacion|nacional)|art$|dnp$|departamento nacional|unidad nacional|presidencia de la republica)\b/;

/** El texto de una entidad beneficiaria, o null si no sirve o es del orden nacional. */
function entidadTerritorial(valor: unknown): string | null {
  const entidad = textoLimpio(valor, 200);
  if (!entidad || entidad.length < 3) return null;
  return ENTIDAD_NACIONAL.test(claveComparacion(entidad)) ? null : entidad;
}

/** Los municipios del departamento que se reconocen en lo que escribió el modelo, sin repetir. */
function municipiosReconocidos(departamento: string, valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  const posibles = municipiosDe(departamento);
  return [...new Set(valor.flatMap((m) => (typeof m === "string" ? (buscarOpcion(posibles, m) ?? []) : [])))];
}

/** Los departamentos adicionales que se reconocen, sin el principal ni repetidos. */
function otrosTerritorios(principal: string | null, valor: unknown): TerritorioProyecto[] | null {
  if (!principal || !Array.isArray(valor)) return null;
  const vistos = new Set([principal]);
  const territorios = valor.flatMap((entrada: unknown): TerritorioProyecto[] => {
    if (!entrada || typeof entrada !== "object") return [];
    const { departamento: escrito, municipios, entidad } = entrada as Record<string, unknown>;
    const departamento = typeof escrito === "string" ? buscarOpcion(NOMBRES_DEPARTAMENTOS, escrito) : null;
    if (!departamento || vistos.has(departamento)) return [];
    vistos.add(departamento);
    return [{ departamento, municipios: municipiosReconocidos(departamento, municipios), entidad: entidadTerritorial(entidad) }];
  });
  return territorios.length > 0 ? territorios : null;
}

/** Otros territorios como los escribe Hugo en la conversación: uno por línea, `departamento | municipios | entidad`. */
export function territoriosEscritos(texto: string) {
  return texto.split("\n").flatMap((linea) => {
    const [departamento = "", municipios = "", entidad = ""] = linea.split("|").map((parte) => parte.trim());
    return departamento ? [{ departamento, municipios: municipios.split(","), entidad }] : [];
  });
}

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
      const nombre = textoLimpio(valor);
      return nombre && nombre.length >= 3 ? nombre : null;
    }
    case "bpin": {
      if (typeof valor !== "string") return null;
      const digitos = valor.replace(/\D/g, "");
      return digitos.length === 13 || digitos.length === 14 ? digitos : null;
    }
    case "descripcion": {
      const descripcion = textoLimpio(valor, 5000);
      return descripcion && descripcion.length >= 10 ? descripcion : null;
    }
    case "departamento":
      return typeof valor === "string" ? buscarOpcion(NOMBRES_DEPARTAMENTOS, valor) : null;
    case "municipios": {
      const municipios = departamento ? municipiosReconocidos(departamento, valor) : [];
      return municipios.length > 0 ? municipios : null;
    }
    case "entidad":
      return entidadTerritorial(valor);
    case "otrosTerritorios":
      return otrosTerritorios(departamento, valor);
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

/**
 * Documentos que Hugo lee para llenar el formulario. Los datos del registro
 * están en la ficha MGA, el documento técnico y las cartas: con expedientes de
 * cientos de archivos (planos, fotos, APU) leerlos todos no cabe en el tiempo
 * ni en el contexto, y no aporta.
 */
export const MAX_ARCHIVOS_LECTURA = 30;

/** Versiones de un mismo documento que se leen antes de darles cupo a los demás documentos. */
const MAX_VERSIONES_LECTURA = 3;

/** Puntos por palabras del nombre del archivo, según `claveNombre`. */
const PISTAS_NOMBRE: [RegExp, number][] = [
  // Sin límite de palabra a un lado: la MGA exporta la ficha como `BPINMGA2023….pdf`.
  [/\bmga|mga\b/, 10],
  [/\bdocumento tecnico\b|\bdoc tecnico\b|\bdt\b/, 8],
  [/\bficha\b/, 6],
  [/\bpresupuesto\b/, 5],
  [/\bcarta\b|\bcartas\b|\boficio\b/, 4],
  [/\bcertificado\b|\bcertificacion\b|\baval\b|\bconcepto\b/, 4],
  [/\bconvenio\b|\bacuerdo\b|\bfiducia\b/, 3],
  [/\bbpin|bpin\b|\bperfil\b|\bproyecto\b/, 3],
  [/\bestudio\b|\bdiagnostico\b|\bjustificacion\b|\bformulacion\b/, 2],
  [/\bcronograma\b|\bresumen\b/, 2],
  [/\bplano\b|\bplanos\b|\bfoto\b|\bfotos\b|\bregistro fotografico\b|\bapu\b|\bmemoria de calculo\b/, -3],
  [/\bborrado\b|\bborrar\b|\beliminacion\b|\bcargados por error\b/, -12],
  [/\bleer\b|\bleeme\b|\breadme\b|\bcopia\b/, -5],
];

/** Puntos por tipo: los documentos de texto primero. Las imágenes no se leen. */
function puntosTipo(mimeType: string): number | null {
  if (mimeType.startsWith("image/")) return null;
  if (mimeType === "application/pdf" || mimeType.includes("wordprocessingml")) return 2;
  if (mimeType.startsWith("text/") || mimeType === MIME_CAPA) return 0;
  return 1;
}

/** Nombre sin extensión y listo para comparar, con los números separados de las letras ("feb27" → "feb 27"). */
const claveNombre = (nombre: string) =>
  claveComparacion(nombre.replace(/\.[a-z0-9]{2,5}$/i, ""))
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2");

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MES =
  "(ene|enero|feb|febrero|mar|marzo|abr|abril|may|mayo|jun|junio|jul|julio|ago|agosto|sep|sept|septiembre|oct|octubre|nov|noviembre|dic|diciembre)";
const FECHA_NUMERICA = /\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/;
const DIA_MES = new RegExp(`\\b(\\d{1,2}) (?:de )?${MES}\\b`);
const MES_DIA = new RegExp(`\\b${MES} (\\d{1,2})\\b`);
const SOLO_MES = new RegExp(`\\b${MES}\\b`);
const ANIO = /\b20\d{2}\b/;

/** Lo que tienen en común los nombres de las versiones de un documento: sin fechas, códigos largos ni "final" o "ajustado". */
function serieDocumento(clave: string): string {
  const serie = clave
    .replace(new RegExp(`${FECHA_NUMERICA.source}( \\d{4}\\b)?`, "g"), " ")
    .replace(new RegExp(DIA_MES, "g"), " ")
    .replace(new RegExp(MES_DIA, "g"), " ")
    .replace(new RegExp(SOLO_MES, "g"), " ")
    .replace(/\b(?:v|r|version|rev) \d+\b/g, " ")
    .replace(/\b(?:20\d{2}|\d{6,}|final|ajustado|ajustada|version)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return serie || clave;
}

/** Fecha del nombre como número comparable (20250310), o null si no trae. Sin año, se supone `anioSupuesto`. */
function fechaNombre(clave: string, anioSupuesto: number): number | null {
  const completa = clave.match(FECHA_NUMERICA);
  if (completa) return Number(completa.slice(1, 4).join(""));
  const diaMes = clave.match(DIA_MES);
  const mesDia = clave.match(MES_DIA);
  const mes = diaMes?.[2] ?? mesDia?.[1] ?? clave.match(SOLO_MES)?.[1];
  const anio = clave.match(ANIO)?.[0];
  if (!mes && !anio) return null;
  const dia = Number(diaMes?.[1] ?? mesDia?.[2] ?? 0);
  return Number(anio ?? anioSupuesto) * 10_000 + (mes ? MESES.indexOf(mes.slice(0, 3)) + 1 : 0) * 100 + dia;
}

type Candidato = { clave: string; tipo: string; indice: number };

/** Las versiones que sobran de cada documento: las más antiguas según la fecha o el número del nombre. */
function versionesSobrantes(candidatos: readonly Candidato[]): Set<number> {
  const anios = candidatos.flatMap(({ clave }) => {
    const anio = clave.match(FECHA_NUMERICA)?.[1] ?? clave.match(ANIO)?.[0];
    return anio ? [Number(anio)] : [];
  });
  const anioSupuesto = anios.reduce((mayor, anio) => Math.max(mayor, anio), 0);
  const series = Map.groupBy(candidatos, (c) => `${c.tipo}/${serieDocumento(c.clave)}`);
  return new Set(
    [...series.values()].flatMap((versiones) =>
      versiones
        .map((v) => ({ ...v, fecha: fechaNombre(v.clave, anioSupuesto) ?? -1 }))
        .sort((a, b) => b.fecha - a.fecha || b.clave.localeCompare(a.clave, "es", { numeric: true }) || a.indice - b.indice)
        .slice(MAX_VERSIONES_LECTURA)
        .map((v) => v.indice),
    ),
  );
}

/**
 * Los archivos que Hugo lee, del más útil al menos útil, hasta
 * `MAX_ARCHIVOS_LECTURA`. Ordena por pistas en el nombre y por tipo. Con
 * empate, conserva el orden en que se subieron. De un documento con muchas
 * versiones van primero las más recientes y las demás solo si sobra cupo.
 */
export function archivosParaLectura<T extends { nombre: string; mimeType: string }>(archivos: readonly T[]): T[] {
  const candidatos = archivos
    .flatMap((archivo, indice) => {
      const tipo = puntosTipo(archivo.mimeType);
      if (tipo === null) return [];
      const clave = claveNombre(archivo.nombre);
      const puntos = PISTAS_NOMBRE.reduce((total, [patron, valor]) => (patron.test(clave) ? total + valor : total), tipo);
      return [{ archivo, indice, puntos, clave, tipo: archivo.mimeType }];
    });
  const sobrantes = versionesSobrantes(candidatos);
  return candidatos
    .sort((a, b) => Number(sobrantes.has(a.indice)) - Number(sobrantes.has(b.indice)) || b.puntos - a.puntos || a.indice - b.indice)
    .slice(0, MAX_ARCHIVOS_LECTURA)
    .map((c) => c.archivo);
}
