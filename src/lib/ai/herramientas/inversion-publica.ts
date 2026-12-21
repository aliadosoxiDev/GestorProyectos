import "server-only";
import { z } from "zod";
import { objetoCompatible, recuperar, terminosSinCobertura } from "../recuperacion";
import { consultarSocrata } from "./datos-abiertos";
import { prefijoUnspsc } from "./unspsc";
import { departamentoConsultable, municipioConsultable } from "@/lib/territorio";
import type { DocumentoWeb } from "./lectura-web";

type Fuente = {
  id: string;
  nombre: string;
  columnas: string;
  fecha?: string;
  vigencia?: string;
  municipio?: string;
  departamento?: string;
  bpin?: string;
  unspsc?: string;
  sector?: string;
  /** Condición que deja solo lo financiado por Obras por Impuestos. */
  obrasPorImpuestos?: string;
  /** Sin columnas de territorio propias: el municipio se resuelve con la localización del DNP. */
  porLocalizacion?: true;
};

/** Sectores del DNP, escritos igual en proyectos, ejecución y localización. */
const SECTORES_DNP = [
  "Agricultura Y Desarrollo Rural", "Ambiente Y Desarrollo Sostenible", "Ciencia, Tecnología E Innovación",
  "Comercio, Industria Y Turismo", "Congreso De La República", "Cultura", "Deporte Y Recreación", "Educación",
  "Empleo Público", "Fiscalía", "Gobierno Territorial", "Hacienda", "Igualdad Y Equidad",
  "Inclusión Social Y Reconciliación", "Información Estadística", "Interior", "Justicia Y Del Derecho",
  "Minas Y Energía", "Organismos De Control", "Planeación", "Presidencia De La República", "Rama Judicial",
  "Registraduría", "Relaciones Exteriores", "Salud Y Protección Social",
  "Sistema Integral De Verdad, Justicia, Reparación Y No Repetición",
  "Tecnologías De La Información Y Las Comunicaciones", "Trabajo", "Transporte", "Vivienda, Ciudad Y Territorio",
] as const;

/** Tipo de proyecto con que el DNP marca los de Obras por Impuestos. */
const TIPO_OXI = "Obras por Impuestos";
/** BPIN que se traen de la localización para cruzar con proyectos. Se toman los más recientes. */
const MAX_BPIN_TERRITORIO = 5000;
/** BPIN por consulta: los de una página de proyectos. */
const MAX_BPIN_CONSULTA = 5;
/** Contratos más recientes por BPIN cuando se consultan varios. */
const CONTRATOS_POR_BPIN = 3;
/** Totales por BPIN en Socrata. Los importes vienen como texto. */
const RESUMEN_EJECUCION = [
  "bpin", "max(nombre_del_proyecto) as nombre_del_proyecto", "min(vigencia) as primera_vigencia",
  "max(vigencia) as ultima_vigencia", "count(*) as registros",
  ...["vigente", "comprometido", "obligado", "pagado"].map((v) => `sum(valor${v}::number) as ${v}`),
].join(",");
const COLUMNAS_RESUMEN = "bpin,nombre_del_proyecto,primera_vigencia,ultima_vigencia,registros,vigente,comprometido,obligado,pagado";

/** Campos públicos necesarios para comparar antecedentes. Los importes son de referencia. */
const fuentes: Record<string, Fuente> = {
  secop1: {
    id: "f789-7hwg", nombre: "SECOP I, procesos",
    columnas: "numero_de_constancia,nombre_entidad,departamento_entidad,municipio_entidad,orden_entidad,estado_del_proceso,fecha_de_cargue_en_el_secop,id_clase,cuantia_proceso,cuantia_contrato,moneda,codigo_bpin,ruta_proceso_en_secop_i,detalle_del_objeto_a_contratar",
    fecha: "fecha_de_cargue_en_el_secop", municipio: "municipio_entidad", departamento: "departamento_entidad", bpin: "codigo_bpin", unspsc: "id_clase",
  },
  procesos: {
    id: "p6dx-8zbt", nombre: "SECOP II, procesos",
    columnas: "id_del_proceso,entidad,departamento_entidad,ciudad_entidad,ordenentidad,fecha_de_publicacion_del,estado_del_procedimiento,codigo_principal_de_categoria,precio_base,valor_total_adjudicacion,urlproceso,nombre_del_procedimiento",
    fecha: "fecha_de_publicacion_del", municipio: "ciudad_entidad", departamento: "departamento_entidad", unspsc: "codigo_principal_de_categoria",
  },
  contratos: {
    id: "jbjy-vk9h", nombre: "SECOP II, contratos",
    columnas: "id_contrato,proceso_de_compra,nombre_entidad,departamento,ciudad,orden,fecha_de_firma,estado_contrato,codigo_de_categoria_principal,valor_del_contrato,urlproceso,objeto_del_contrato",
    fecha: "fecha_de_firma", municipio: "ciudad", departamento: "departamento", unspsc: "codigo_de_categoria_principal",
  },
  proyectos: {
    id: "cf9k-55fw", nombre: "DNP, proyectos de inversión",
    columnas: "bpin,nombreproyecto,tipoproyecto,estadoproyecto,horizonte,sector,entidadresponsable,valortotalproyecto,totalbeneficiario,objetivogeneral",
    bpin: "bpin", sector: "sector", obrasPorImpuestos: `tipoproyecto='${TIPO_OXI}'`, porLocalizacion: true,
  },
  ejecucion: {
    id: "v4ap-cvae", nombre: "DNP, ejecución por fuente de financiación",
    columnas: "bpin,vigencia,nombre_del_proyecto,sector,entidadresponsable,fuentedefinanciaci_n,valorvigente,valorcomprometido,valorobligado,valorpagado",
    bpin: "bpin", vigencia: "vigencia", sector: "sector",
    obrasPorImpuestos: "upper(fuentedefinanciaci_n)='OBRAS POR IMPUESTOS'",
  },
  contratos_bpin: {
    id: "uwns-mbwd", nombre: "DNP, contratos asociados a proyectos",
    columnas: "bpin,nombreproyecto,vigenciacontrato,referenciacontrato,estadocontrato,valorcontrato,urlproceso,objetodelcontrato",
    bpin: "bpin", vigencia: "vigenciacontrato",
  },
  territorio: {
    id: "xikz-44ja", nombre: "DNP, localización de proyectos",
    columnas: "bpin,nombreproyecto,sector,entidadresponsable,codigodepartamento,departamento,codigomunicipio,municipio",
    bpin: "bpin", municipio: "municipio", departamento: "departamento", sector: "sector",
  },
  tienda: {
    id: "rgxm-mmea", nombre: "Tienda Virtual del Estado, órdenes",
    columnas: "identificador_de_la_orden,fecha,entidad,ciudad,departamento,estado,agregacion,total,items",
    fecha: "fecha", municipio: "ciudad", departamento: "departamento",
  },
  paa: {
    id: "9sue-ezhx", nombre: "Planes anuales de adquisiciones, valores previstos",
    columnas: "identificador_unico,nombre_entidad,annio,version_del_paa,fecha_version,valor_total_esperado,categorias_unspsc,url_proceso,descripcion",
    vigencia: "annio", unspsc: "categorias_unspsc",
  },
};

const codigoBpin = z.string().regex(/^\d{6,20}$/);

export const filtrosInversion = z.object({
  fuente: z.enum(["secop1", "procesos", "contratos", "proyectos", "ejecucion", "contratos_bpin", "territorio", "tienda", "paa"]),
  similaresA: z.string().trim().min(3).max(240).optional().describe("Necesidad a comparar con hasta 40 antecedentes de la selección. Usa municipio, UNSPSC o un término amplio para acotar"),
  consulta: z.string().trim().min(2).max(100).optional().describe("Tema o entidad para buscar por texto libre"),
  municipio: z.string().trim().min(2).max(80).optional().describe("Nombre oficial o como lo escriba SECOP, por ejemplo Cali o Santiago de Cali. Con homónimos indica el departamento"),
  departamento: z.string().trim().min(2).max(80).optional(),
  anio: z.number().int().min(1990).max(2100).optional().describe("Año de publicación, firma, orden o vigencia según la fuente"),
  bpin: z.union([codigoBpin, z.array(codigoBpin).min(1).max(MAX_BPIN_CONSULTA)]).optional()
    .describe("Uno o hasta cinco BPIN. Con varios, ejecucion devuelve los totales de cada proyecto y contratos_bpin los tres contratos más recientes de cada uno"),
  unspsc: z.string().trim().refine((c) => prefijoUnspsc(c) !== null, "Código UNSPSC de 2, 4, 6 u 8 dígitos").optional()
    .describe("Segmento (2 dígitos), familia (4), clase (6) o código de 8. Un código que termina en 00 cubre todo su nivel"),
  sector: z.enum(SECTORES_DNP).optional().describe("Sector del DNP. Sirve en proyectos, ejecucion y territorio"),
  obrasPorImpuestos: z.boolean().optional()
    .describe("Solo proyectos de Obras por Impuestos en proyectos, o ejecución con esa fuente de financiación en ejecucion"),
  pagina: z.number().int().min(1).max(20).optional(),
});

type Filtros = z.infer<typeof filtrosInversion>;
const literal = (s: string) => "'" + s.replaceAll("'", "''") + "'";
/** Los BPIN pedidos, sin repetir. Vacío si no se pidió ninguno. */
const listaBpin = (bpin: Filtros["bpin"]) => [...new Set(bpin === undefined ? [] : typeof bpin === "string" ? [bpin] : bpin)];

/** Condición SoQL del municipio o el departamento con todas sus formas escritas. */
function condicionTerritorio(columna: string, campo: "municipio" | "departamento", f: Filtros) {
  // Cada fuente escribe distinto el territorio: se consultan todas las formas conocidas.
  const { variantes } = campo === "municipio" ? municipioConsultable(f[campo]!, f.departamento) : departamentoConsultable(f[campo]!);
  return `upper(${columna}) in (${variantes.map(literal).join(",")})`;
}

/**
 * Arma la consulta y valida los filtros sin llamar a la red. En proyectos el
 * municipio y el departamento van a `localizacion`, que trae los BPIN del
 * territorio. `buscarInversion` cruza esos BPIN con los proyectos.
 */
export function consultaInversion(entrada: Filtros) {
  const leidos = filtrosInversion.parse(entrada);
  // Un alias puede ser el nombre de otro municipio: "San Pedro" de San Pedro de
  // los Milagros también es San Pedro (Sucre). El departamento lo acota siempre.
  const f = leidos.municipio && !leidos.departamento
    ? { ...leidos, departamento: municipioConsultable(leidos.municipio).departamento ?? undefined }
    : leidos;
  const fuente = fuentes[f.fuente];
  const bpins = listaBpin(f.bpin);
  const varios = bpins.length > 1;
  if (varios && f.similaresA) throw new Error("similaresA se usa con un solo BPIN");
  // Con varios BPIN, la ejecución se resume por proyecto y los contratos se reparten.
  const modo = varios && f.fuente === "ejecucion" ? "resumen" : varios && f.fuente === "contratos_bpin" ? "reparto" : null;
  const lote = f.similaresA ? 40 : modo === "resumen" ? bpins.length : 5;
  const territorial = Boolean(fuente.porLocalizacion && (f.municipio || f.departamento));
  const condiciones: string[] = [];
  const enTerritorio: string[] = [];
  for (const campo of ["municipio", "departamento", "bpin", "unspsc", "sector"] as const) {
    const valor = f[campo];
    if (!valor) continue;
    if (territorial && (campo === "municipio" || campo === "departamento")) {
      enTerritorio.push(condicionTerritorio(fuentes.territorio[campo]!, campo, f));
      continue;
    }
    const columna = fuente[campo];
    if (!columna) throw new Error(`La fuente ${f.fuente} no admite el filtro ${campo}`);
    if (campo === "unspsc") {
      // El esquema ya validó el código, así que el prefijo solo tiene dígitos.
      const prefijo = prefijoUnspsc(f.unspsc!)!;
      // SECOP I guarda la clase (6 dígitos), SECOP II el código con "V1." y el
      // plan anual una lista separada por punto y coma.
      if (f.fuente === "secop1") condiciones.push(`${columna} like '${prefijo.slice(0, 6)}%'`);
      else if (f.fuente === "paa") condiciones.push(`(${columna} like '${prefijo}%' OR ${columna} like '%;${prefijo}%')`);
      else condiciones.push(`${columna} like 'V1.${prefijo}%'`);
    } else if (campo === "bpin") {
      condiciones.push(varios ? `${columna} in (${bpins.map(literal).join(",")})` : `${columna}=${literal(bpins[0])}`);
    } else if (campo === "sector") {
      condiciones.push(`${columna}=${literal(f.sector!)}`);
      // La localización también tiene sector: filtrar ahí evita páginas vacías al cruzar.
      if (territorial) enTerritorio.push(`sector=${literal(f.sector!)}`);
    } else condiciones.push(condicionTerritorio(columna, campo, f));
  }
  if (f.obrasPorImpuestos) {
    if (!fuente.obrasPorImpuestos) throw new Error("Obras por Impuestos se filtra en proyectos o ejecucion");
    condiciones.push(fuente.obrasPorImpuestos);
    // Todos los proyectos de Obras por Impuestos están a cargo de la ART. Acotar la
    // localización a esa entidad evita recortar un departamento grande antes del cruce.
    if (territorial) enTerritorio.push("entidadresponsable like 'Agencia de Renovación del Territorio%'");
  }
  if (!condiciones.length && !enTerritorio.length && !f.consulta) throw new Error("Indica tema, entidad, territorio, BPIN o UNSPSC");
  if (f.anio) {
    if (fuente.fecha) {
      condiciones.push(`${fuente.fecha} >= '${f.anio}-01-01' AND ${fuente.fecha} < '${f.anio + 1}-01-01'`);
    } else if (fuente.vigencia) {
      condiciones.push(`${fuente.vigencia}=${f.fuente === "paa" ? f.anio : literal(String(f.anio))}`);
    } else throw new Error("Esta fuente no admite año. Usa ejecucion para consultar vigencias");
  }
  // Socrata coloca las fechas vacías primero en orden descendente.
  if (!f.anio && fuente.fecha) condiciones.push(`${fuente.fecha} IS NOT NULL`);
  const url = new URL(`https://www.datos.gov.co/resource/${fuente.id}.json`);
  const orden = fuente.fecha ?? fuente.vigencia;
  if (modo === "resumen" && f.pagina && f.pagina > 1) throw new Error("Los totales por BPIN caben en una página");
  const columnas = modo === "resumen" ? COLUMNAS_RESUMEN : fuente.columnas;
  url.search = new URLSearchParams({
    $select: modo === "resumen" ? RESUMEN_EJECUCION : fuente.columnas,
    ...(modo === "resumen" && { $group: "bpin" }),
    $order: modo === "resumen" ? "bpin DESC" : orden ? `${orden} DESC,:id` : ":id",
    $limit: String(lote + 1), $offset: String(((f.pagina ?? 1) - 1) * lote),
    // En el cruce, el texto libre se busca en la localización, que trae nombre y entidad.
    ...(f.consulta && !territorial && { $q: f.consulta }),
    ...(condiciones.length && { $where: condiciones.join(" AND ") }),
  }).toString();
  if (!territorial) return { url, fuente, columnas, lote, localizacion: null, modo, bpins };
  // El BPIN empieza por el año de registro: en orden descendente salen primero los recientes.
  const localizacion = new URL(`https://www.datos.gov.co/resource/${fuentes.territorio.id}.json`);
  localizacion.search = new URLSearchParams({
    $select: "bpin", $group: "bpin", $order: "bpin DESC", $limit: String(MAX_BPIN_TERRITORIO),
    $where: enTerritorio.join(" AND "),
    ...(f.consulta && { $q: f.consulta }),
  }).toString();
  return { url, fuente, columnas, lote, localizacion, modo, bpins };
}

/** BPIN de Obras por Impuestos. Son menos de 2.000 y el DNP los actualiza a diario. */
let cacheOxi: { bpins: Set<string>; vence: number } | null = null;
async function bpinsObrasPorImpuestos() {
  if (cacheOxi && cacheOxi.vence > Date.now()) return cacheOxi.bpins;
  const url = new URL(`https://www.datos.gov.co/resource/${fuentes.proyectos.id}.json`);
  url.search = new URLSearchParams({ $select: "bpin", $where: `tipoproyecto='${TIPO_OXI}'`, $limit: "10000" }).toString();
  const filas = z.array(z.object({ bpin: z.string() })).parse(await consultarSocrata(url));
  cacheOxi = { bpins: new Set(filas.map((r) => r.bpin)), vence: Date.now() + 6 * 3600_000 };
  return cacheOxi.bpins;
}

/**
 * Proyectos de un territorio: BPIN de la localización, cruzados con Obras por
 * Impuestos si se pidió, y la página de proyectos que les corresponde. Las filas
 * quedan en el orden de la localización.
 */
async function proyectosDelTerritorio(f: Filtros, url: URL, localizacion: URL, lote: number) {
  const filas = z.array(z.object({ bpin: z.string() })).parse(await consultarSocrata(localizacion));
  const recortado = filas.length >= MAX_BPIN_TERRITORIO;
  let bpins = filas.map((r) => r.bpin);
  if (f.obrasPorImpuestos) {
    const oxi = await bpinsObrasPorImpuestos();
    bpins = bpins.filter((b) => oxi.has(b));
  }
  const desde = ((f.pagina ?? 1) - 1) * lote;
  const pagina = bpins.slice(desde, desde + lote);
  const final = new URL(url);
  const enPagina = `bpin in (${pagina.map(literal).join(",")})`;
  const where = final.searchParams.get("$where");
  final.searchParams.set("$where", where ? `${where} AND ${enPagina}` : enPagina);
  final.searchParams.set("$limit", String(lote));
  final.searchParams.set("$offset", "0");
  const proyectos = pagina.length
    ? z.array(z.record(z.string(), z.unknown())).parse(await consultarSocrata(final))
    : [];
  const orden = new Map(pagina.map((b, i) => [b, i]));
  proyectos.sort((a, b) => (orden.get(String(a.bpin)) ?? 0) - (orden.get(String(b.bpin)) ?? 0));
  return { url: final, filas: proyectos, hayMas: bpins.length > desde + lote, enTerritorio: bpins.length, recortado };
}

/**
 * Contratos de varios BPIN, una consulta por proyecto. Juntos en un `in`, el
 * portal tarda más de 30 segundos y un proyecto con miles de contratos llena
 * la página. Por BPIN responde en uno o dos segundos.
 */
async function contratosPorBpin(url: URL, bpins: string[], pagina: number) {
  const where = url.searchParams.get("$where")!;
  const enLista = where.match(/bpin in \([^)]*\)/)![0];
  const respuestas = await Promise.all(bpins.map(async (bpin) => {
    const individual = new URL(url);
    individual.searchParams.set("$where", where.replace(enLista, `bpin=${literal(bpin)}`));
    individual.searchParams.set("$limit", String(CONTRATOS_POR_BPIN + 1));
    individual.searchParams.set("$offset", String((pagina - 1) * CONTRATOS_POR_BPIN));
    const filas = z.array(z.record(z.string(), z.unknown())).parse(await consultarSocrata(individual));
    return { bpin, url: individual, filas };
  }));
  return {
    porBpin: respuestas.map((r) => ({ url: r.url, filas: r.filas.slice(0, CONTRATOS_POR_BPIN) })),
    hayMas: respuestas.some((r) => r.filas.length > CONTRATOS_POR_BPIN),
    // En páginas siguientes, quedarse sin filas solo indica que ya se mostraron todas.
    sinFilas: pagina === 1 ? respuestas.filter((r) => !r.filas.length).map((r) => r.bpin) : [],
  };
}

/** Quita los ceros de relleno que Socrata agrega a las sumas. */
const sinCeros = (v: unknown) => typeof v === "string" ? v.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") : v;

export async function buscarInversion(f: Filtros) {
  const consulta = consultaInversion(f);
  const { fuente, columnas, lote, localizacion, modo, bpins } = consulta;
  let url = consulta.url;
  let filas: Record<string, unknown>[];
  let hayMas: boolean;
  let territorio: { enTerritorio: number; recortado: boolean } | null = null;
  let sinFilas: string[] | null = null;
  // Cada fila conserva la URL que la trajo, para citarla.
  let urlDeFila: URL[] | null = null;
  if (modo === "reparto") {
    const reparto = await contratosPorBpin(url, bpins, f.pagina ?? 1);
    filas = reparto.porBpin.flatMap((r) => r.filas);
    urlDeFila = reparto.porBpin.flatMap((r) => r.filas.map(() => r.url));
    ({ hayMas, sinFilas } = reparto);
  } else if (localizacion) {
    const cruce = await proyectosDelTerritorio(f, url, localizacion, lote);
    ({ url, filas, hayMas } = cruce);
    territorio = { enTerritorio: cruce.enTerritorio, recortado: cruce.recortado };
  } else {
    filas = z.array(z.record(z.string(), z.unknown())).parse(await consultarSocrata(url));
    hayMas = filas.length > lote;
    if (modo === "resumen") {
      const presentes = new Set(filas.map((r) => String(r.bpin)));
      sinFilas = bpins.filter((b) => !presentes.has(b));
    }
  }
  const visibles = modo === "reparto" ? filas : filas.slice(0, lote);
  const documentos = visibles.map((fila, i): DocumentoWeb => {
    const texto = columnas.split(",").flatMap((campo) => {
      const valor = modo === "resumen" ? sinCeros(fila[campo]) : fila[campo];
      if (valor == null) return [];
      const dato = typeof valor === "object" ? JSON.stringify(valor) : String(valor);
      return [campo + ": " + (dato.length > 500 ? dato.slice(0, 500) + " [recortado]" : dato)];
    }).join("\n");
    if (!texto) throw new Error("La fuente no devolvió los campos esperados");
    return { url: (urlDeFila?.[i] ?? url).href, titulo: modo === "resumen" ? "DNP, totales de ejecución por BPIN" : fuente.nombre, paginas: [texto], pdf: false };
  });
  const pagina = f.pagina ?? 1;
  const siguiente = hayMas && pagina < 20 ? pagina + 1 : null;
  // El territorio ya va como filtro: no es una palabra que deba aparecer en el texto.
  const cobertura = (tema: string | undefined, docs: DocumentoWeb[]) => tema
    ? terminosSinCobertura(tema, docs.map((d) => d.paginas[0]), [f.municipio, f.departamento].filter((v) => v !== undefined))
    : [];
  // Cuántos proyectos hay en el territorio con los filtros, y si la lista se recortó a los más recientes.
  const extra = {
    ...(territorio && { proyectosEnTerritorio: territorio.enTerritorio, ...(territorio.recortado && { recortadoALosRecientes: MAX_BPIN_TERRITORIO }) }),
    // Un BPIN sin filas no prueba que no haya ejecución ni contratos: puede faltar en el conjunto.
    ...(sinFilas && sinFilas.length > 0 && { bpinSinFilas: sinFilas }),
  };
  if (!f.similaresA) return { documentos, siguiente, sinCobertura: cobertura(f.consulta, documentos), ...extra };
  // Ordena por el objeto de la contratación, sin usar cifras ni nombres de proveedores como señal.
  const candidatos = filas.slice(0, lote).map((fila, i) => ({
    documento: String(i), titulo: fuente.nombre, version: null,
    texto: [fila.detalle_del_objeto_a_contratar, fila.nombre_del_procedimiento, fila.objeto_del_contrato,
      fila.nombreproyecto, fila.objetivogeneral, fila.nombre_del_proyecto, fila.objetodelcontrato,
      fila.agregacion, fila.items, fila.descripcion].filter(Boolean).join(" ").slice(0, 1200),
  }));
  const necesidad = f.similaresA;
  const compatibles = candidatos.filter((c) => objetoCompatible(necesidad, c.texto));
  const { motor, resultados } = await recuperar(compatibles, necesidad, 5);
  const elegidos = resultados.map((r) => documentos[Number(r.documento)]);
  return { documentos: elegidos, siguiente, motor, examinados: candidatos.length, sinCobertura: cobertura(necesidad, elegidos), ...extra };
}

/** Comprueba la estructura pública que consume cada conector sin descargar registros. */
export async function revisarFuentesInversion() {
  const informe = [];
  for (const [clave, fuente] of Object.entries(fuentes)) {
    try {
      const url = new URL(`https://www.datos.gov.co/api/views/${fuente.id}`);
      const metadatos = z.object({
        rowsUpdatedAt: z.number().nullish(),
        columns: z.array(z.object({ fieldName: z.string() })),
      }).parse(await consultarSocrata(url));
      const disponibles = new Set(metadatos.columns.map((c) => c.fieldName));
      const faltantes = fuente.columnas.split(",").filter((c) => !disponibles.has(c));
      const fecha = metadatos.rowsUpdatedAt ? new Date(metadatos.rowsUpdatedAt * 1000).toISOString().slice(0, 10) : null;
      informe.push({ clave, conjunto: fuente.id, fecha, estado: faltantes.length ? "Faltan campos" : "Disponible", detalle: faltantes.join(", ") });
    } catch (error) {
      informe.push({ clave, conjunto: fuente.id, fecha: null, estado: "Sin verificar", detalle: error instanceof Error ? error.message : "Error" });
    }
  }
  return informe;
}

/** La Biblioteca publica el mismo inventario que consulta Hugo. */
export const fuentesInversion = Object.values(fuentes).map(({ id, nombre }) => ({ id, nombre }));
