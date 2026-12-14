import "server-only";
import { z } from "zod";
import { objetoCompatible, recuperar, terminosSinCobertura } from "./recuperacion";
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
};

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
    columnas: "bpin,nombreproyecto,estadoproyecto,horizonte,sector,entidadresponsable,valortotalproyecto,totalbeneficiario,objetivogeneral",
    bpin: "bpin",
  },
  ejecucion: {
    id: "v4ap-cvae", nombre: "DNP, ejecución por fuente de financiación",
    columnas: "bpin,vigencia,nombre_del_proyecto,sector,entidadresponsable,fuentedefinanciaci_n,valorvigente,valorcomprometido,valorobligado,valorpagado",
    bpin: "bpin", vigencia: "vigencia",
  },
  contratos_bpin: {
    id: "uwns-mbwd", nombre: "DNP, contratos asociados a proyectos",
    columnas: "bpin,nombreproyecto,vigenciacontrato,referenciacontrato,estadocontrato,valorcontrato,urlproceso,objetodelcontrato",
    bpin: "bpin", vigencia: "vigenciacontrato",
  },
  territorio: {
    id: "xikz-44ja", nombre: "DNP, localización de proyectos",
    columnas: "bpin,codigodepartamento,departamento,codigomunicipio,municipio",
    bpin: "bpin", municipio: "municipio", departamento: "departamento",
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

export const filtrosInversion = z.object({
  fuente: z.enum(["secop1", "procesos", "contratos", "proyectos", "ejecucion", "contratos_bpin", "territorio", "tienda", "paa"]),
  similaresA: z.string().trim().min(3).max(240).optional().describe("Necesidad a comparar con hasta 40 antecedentes de la selección. Usa municipio, UNSPSC o un término amplio para acotar"),
  consulta: z.string().trim().min(2).max(100).optional().describe("Tema o entidad para buscar por texto libre"),
  municipio: z.string().trim().min(2).max(80).optional().describe("Nombre oficial o como lo escriba SECOP, por ejemplo Cali o Santiago de Cali. Con homónimos indica el departamento"),
  departamento: z.string().trim().min(2).max(80).optional(),
  anio: z.number().int().min(1990).max(2100).optional().describe("Año de publicación, firma, orden o vigencia según la fuente"),
  bpin: z.string().regex(/^\d{6,20}$/).optional(),
  unspsc: z.string().trim().refine((c) => prefijoUnspsc(c) !== null, "Código UNSPSC de 2, 4, 6 u 8 dígitos").optional()
    .describe("Segmento (2 dígitos), familia (4), clase (6) o código de 8. Un código que termina en 00 cubre todo su nivel"),
  pagina: z.number().int().min(1).max(20).optional(),
});

type Filtros = z.infer<typeof filtrosInversion>;
const literal = (s: string) => "'" + s.replaceAll("'", "''") + "'";

export function consultaInversion(entrada: Filtros) {
  const f = filtrosInversion.parse(entrada);
  const fuente = fuentes[f.fuente];
  if (f.similaresA && f.fuente === "territorio") throw new Error("Selecciona una fuente con descripción del proyecto o contrato");
  const lote = f.similaresA ? 40 : 5;
  const condiciones: string[] = [];
  for (const campo of ["municipio", "departamento", "bpin", "unspsc"] as const) {
    const valor = f[campo];
    if (!valor) continue;
    const columna = fuente[campo];
    if (!columna) throw new Error(`La fuente ${f.fuente} no admite el filtro ${campo}`);
    if (campo === "unspsc") {
      // El esquema ya validó el código, así que el prefijo solo tiene dígitos.
      const prefijo = prefijoUnspsc(valor)!;
      // SECOP I guarda la clase (6 dígitos), SECOP II el código con "V1." y el
      // plan anual una lista separada por punto y coma.
      if (f.fuente === "secop1") condiciones.push(`${columna} like '${prefijo.slice(0, 6)}%'`);
      else if (f.fuente === "paa") condiciones.push(`(${columna} like '${prefijo}%' OR ${columna} like '%;${prefijo}%')`);
      else condiciones.push(`${columna} like 'V1.${prefijo}%'`);
    } else if (campo === "bpin") condiciones.push(`${columna}=${literal(valor)}`);
    else {
      // Cada fuente escribe distinto el territorio: se consultan todas las formas conocidas.
      const { variantes } = campo === "municipio" ? municipioConsultable(valor, f.departamento) : departamentoConsultable(valor);
      condiciones.push(`upper(${columna}) in (${variantes.map(literal).join(",")})`);
    }
  }
  if (!condiciones.length && !f.consulta) throw new Error("Indica tema, entidad, territorio, BPIN o UNSPSC");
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
  url.search = new URLSearchParams({
    $select: fuente.columnas, $order: orden ? `${orden} DESC,:id` : ":id",
    $limit: String(lote + 1), $offset: String(((f.pagina ?? 1) - 1) * lote),
    ...(f.consulta && { $q: f.consulta }),
    ...(condiciones.length && { $where: condiciones.join(" AND ") }),
  }).toString();
  return { url, fuente, lote };
}

export async function buscarInversion(f: Filtros) {
  const { url, fuente, lote } = consultaInversion(f);
  const filas = z.array(z.record(z.string(), z.unknown())).parse(await consultarSocrata(url));
  const documentos = filas.slice(0, lote).map((fila): DocumentoWeb => {
    const texto = fuente.columnas.split(",").flatMap((campo) => {
      const valor = fila[campo];
      if (valor == null) return [];
      const dato = typeof valor === "object" ? JSON.stringify(valor) : String(valor);
      return [campo + ": " + (dato.length > 500 ? dato.slice(0, 500) + " [recortado]" : dato)];
    }).join("\n");
    if (!texto) throw new Error("La fuente no devolvió los campos esperados");
    return { url: url.href, titulo: fuente.nombre, paginas: [texto], pdf: false };
  });
  const pagina = f.pagina ?? 1;
  const siguiente = filas.length > lote && pagina < 20 ? pagina + 1 : null;
  // El territorio ya va como filtro: no es una palabra que deba aparecer en el texto.
  const cobertura = (tema: string | undefined, docs: DocumentoWeb[]) => tema
    ? terminosSinCobertura(tema, docs.map((d) => d.paginas[0]), [f.municipio, f.departamento].filter((v) => v !== undefined))
    : [];
  if (!f.similaresA) return { documentos, siguiente, sinCobertura: cobertura(f.consulta, documentos) };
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
  return { documentos: elegidos, siguiente, motor, examinados: candidatos.length, sinCobertura: cobertura(necesidad, elegidos) };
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
