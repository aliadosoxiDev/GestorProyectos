import "server-only";
import { z } from "zod";
import { DEPARTAMENTOS, NOMBRES_DEPARTAMENTOS } from "@/features/catalogos/divipola";
import { focalizacion, FUENTE_TERRITORIOS } from "@/features/catalogos/territorios-oxi";
import { consultarAcuerdoMarco } from "@/lib/ai/herramientas/acuerdos-marco";
import { condicionesCargo, consultarHonorarios, GOBERNACIONES, PAGINA_SECOP_II } from "@/lib/ai/herramientas/honorarios";
import { fuentesInversion } from "@/lib/ai/herramientas/inversion-publica";
import { consultarPreciosUnitarios, LISTADOS } from "@/lib/ai/herramientas/precios-unitarios";
import { municipioConsultable } from "@/lib/territorio";
import { buscarUnspsc } from "@/lib/ai/herramientas/unspsc";
import acuerdo from "../../../../contenido/acuerdos-marco/dotaciones-escolares-iii.json";
import indices from "../../../../contenido/indices-dane.json";

const datos = (id: string) => `https://www.datos.gov.co/d/${id}`;
const enlace = (nombre: string, url: string) => ({ nombre, url });
const campo = z.string().trim().max(80);
export const consultaFuente = z.object({
  fuente: z.enum(["honorarios", "apu", "dotacion", "territorio", "unspsc", "indices"]),
  departamento: campo.default(""),
  municipio: campo.default(""),
  consulta: campo.default(""),
});

export type FuenteHugo = {
  id: z.infer<typeof consultaFuente>["fuente"] | "inversion" | "reglas";
  nombre: string;
  /** Bajo qué título se agrupa en la pestaña Consultas. */
  grupo: "Precios y honorarios" | "Clasificación y territorio" | "Inversión pública y reglas del equipo";
  /** Qué se averigua aquí, en una frase. */
  resumen: string;
  estado: string;
  detalle: string;
  enlaces: ReturnType<typeof enlace>[];
  departamentos?: readonly string[];
  ejemplo?: string;
};

/** Solo se envían las fichas al navegador. Los catálogos completos quedan en el servidor. */
export const fuentesHugo: FuenteHugo[] = [
  {
    id: "honorarios", grupo: "Precios y honorarios", resumen: "Cuánto pagan las gobernaciones por cada cargo",
    nombre: "Honorarios de gobernaciones", estado: "Consulta en línea",
    detalle: `SECOP II. ${Object.keys(GOBERNACIONES).length} gobernaciones. Estimaciones mensuales en COP de los últimos doce meses. Los totales por nivel se reutilizan hasta seis horas.`,
    departamentos: Object.keys(GOBERNACIONES), ejemplo: "Ingeniero civil",
    enlaces: [enlace("Contratos de SECOP II", PAGINA_SECOP_II)],
  },
  {
    id: "apu", grupo: "Precios y honorarios", resumen: "Cuánto cuesta cada actividad de obra",
    nombre: "Precios unitarios de obra", estado: "Catálogo local",
    detalle: Object.values(LISTADOS).map((l) => `${l.entidad}. ${l.items.length} APU. ${l.fuentes.map((f) => `${f.titulo} (${f.fecha})`).join(", ")}.`).join(" "),
    departamentos: Object.keys(LISTADOS), ejemplo: "Concreto o 1-01-05",
    enlaces: Object.values(LISTADOS).map((l) => enlace(`Publicaciones de ${l.departamento}`, l.pagina)),
  },
  {
    id: "dotacion", grupo: "Precios y honorarios", resumen: "Precios de mobiliario y dotación por municipio",
    nombre: "Dotaciones escolares III", estado: `Actualizado el ${acuerdo.actualizacion}`,
    detalle: `Colombia Compra Eficiente. Acuerdo Marco ${acuerdo.codigo}. ${acuerdo.items.length} ítems por municipio. Vigencia para órdenes hasta ${acuerdo.vigenciaOrdenes}.`,
    departamentos: Object.keys(acuerdo.zonas), ejemplo: "Aula primaria",
    enlaces: [enlace("Acuerdo marco", acuerdo.minisitio), enlace("Catálogo Excel", acuerdo.catalogo), enlace("Zonas de entrega", acuerdo.anexoZonas)],
  },
  {
    id: "indices", grupo: "Precios y honorarios", resumen: "Series para actualizar precios de otros años",
    nombre: "Índices de precios del DANE", estado: "Series mensuales",
    detalle: "Totales nacionales para actualizar precios. Último mes disponible por serie. " +
      Object.entries(indices).map(([serie, s]) => `${serie} ${s.corte}`).join(", "),
    enlaces: Object.entries(indices).map(([serie, s]) => enlace(`${serie} en Excel`, s.url)),
  },
  {
    id: "unspsc", grupo: "Clasificación y territorio", resumen: "Código de un bien o servicio",
    nombre: "Clasificación UNSPSC", estado: "Catálogo local",
    detalle: "Clases de bienes y servicios de Licitarus derivadas de SECOP I. Hasta ocho coincidencias. Sin actualización automática.",
    ejemplo: "Interventoría o 8011", enlaces: [enlace("Procesos de SECOP I", datos("f789-7hwg"))],
  },
  {
    id: "territorio", grupo: "Clasificación y territorio", resumen: "Qué municipios son ZOMAC o PDET",
    nombre: "Municipios y focalización", estado: "Catálogo local",
    detalle: `DIVIPOLA del DANE del 2026-12-02. ${FUENTE_TERRITORIOS}, corte del 2026-12-08.`,
    departamentos: NOMBRES_DEPARTAMENTOS,
    enlaces: [enlace("DIVIPOLA", datos("gdxc-w37w")), enlace("Municipios PDET", datos("idrk-ba8y"))],
  },
  {
    id: "inversion", grupo: "Inversión pública y reglas del equipo", resumen: "Contratos y proyectos en Datos Abiertos",
    nombre: "Contratación e inversión pública", estado: "Consulta en línea",
    detalle: "Conjuntos que Hugo consulta por entidad, territorio o BPIN. Abre cada fuente para revisar sus registros y su fecha de actualización.",
    enlaces: [...fuentesInversion.map((f) => enlace(f.nombre, datos(f.id))), enlace("Catálogo de Datos Abiertos", "https://www.datos.gov.co/")],
  },
  {
    id: "reglas", grupo: "Inversión pública y reglas del equipo", resumen: "Lo que se exige y cómo se evalúa cada línea",
    nombre: "Requisitos y criterios", estado: "Catálogos del equipo",
    detalle: "Consulta los requisitos del expediente y los criterios de evaluación por línea de inversión.",
    enlaces: [enlace("Requisitos", "/requisitos"), enlace("Criterios", "/criterios")],
  },
];

export async function consultarFuente({ fuente, departamento, municipio, consulta }: z.infer<typeof consultaFuente>): Promise<string[]> {
  const ficha = fuentesHugo.find((f) => f.id === fuente);
  if (ficha?.departamentos && !ficha.departamentos.includes(departamento)) return ["Selecciona un departamento disponible."];
  if (fuente === "honorarios") {
    if (consulta && !condicionesCargo(consulta).length) return ["Usa al menos una palabra de tres letras para el cargo."];
    const { documento } = await consultarHonorarios({ departamento, cargo: consulta || undefined });
    return documento.paginas;
  }
  if (fuente === "indices") {
    const meses = [...new Set(Object.values(indices).flatMap((s) => Object.keys(s.valores)))].sort().reverse();
    const valor = (valores: Record<string, number>, mes: string) => valores[mes]?.toLocaleString("es-CO", { maximumFractionDigits: 10 }) ?? "Sin dato";
    return [[`| Mes | ${Object.keys(indices).join(" | ")} |`, ...meses.map((m) =>
      `| ${m} | ${Object.values(indices).map((s) => valor(s.valores, m)).join(" | ")} |`)].join("\n")];
  }
  if (fuente === "territorio") {
    const municipios = DEPARTAMENTOS.find((d) => d.nombre === departamento)!.municipios;
    return [["| Municipio | ZOMAC | Subregión PDET |", ...municipios.map((m) => {
      const foco = focalizacion(departamento, m)!;
      return `| ${m} | ${foco.zomac ? "Sí" : "No"} | ${foco.pdet ?? "No"} |`;
    })].join("\n")];
  }
  if (!consulta) return ["Escribe un nombre o código."];
  if (fuente === "unspsc") {
    const clases = buscarUnspsc(consulta);
    return clases.length ? [["| Código | Clase | Familia | Segmento |", ...clases.map((c) =>
      `| ${c.codigo} | ${c.nombre} | ${c.familia} | ${c.segmento} |`)].join("\n")] : [];
  }
  if (fuente === "dotacion" && !municipio) return ["Escribe el municipio de entrega."];
  if (fuente === "dotacion") {
    const zonas = acuerdo.zonas as Record<string, Record<string, number[]>>;
    const { nombre } = municipioConsultable(municipio, departamento);
    if (!nombre || !zonas[departamento][nombre]) return [`Revisa el municipio. No figura en las zonas de entrega de ${departamento}.`];
  }
  const resultado = fuente === "apu"
    ? consultarPreciosUnitarios({ consulta, departamento })
    : consultarAcuerdoMarco({ consulta, municipio, departamento });
  const textos = resultado.documentos.flatMap((doc) => doc.paginas);
  if ("sinPrecio" in resultado && Array.isArray(resultado.sinPrecio) && resultado.sinPrecio.length) {
    textos.push(`Sin oferta en este municipio para ${resultado.sinPrecio.join(", ")}.`);
  }
  if (resultado.omitidos) textos.push(`Hay ${resultado.omitidos} coincidencias más. Precisa la búsqueda para verlas.`);
  return textos;
}
