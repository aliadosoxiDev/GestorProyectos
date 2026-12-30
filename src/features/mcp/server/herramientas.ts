import "server-only";
import type { ToolSet } from "ai";
import { z } from "zod";
import { expedienteConMetadatos } from "@/db/expediente";
import { herramientasAlcance } from "@/features/alcance/server/herramientas-alcance";
import { obtenerContextoFase } from "@/features/agentes/data/obtener-contexto-fase";
import { textoPresupuestoFase } from "@/features/agentes/server/agente-estructuracion";
import { seccionModelo } from "@/features/agentes/server/agente-modelo";
import { obtenerCartera } from "@/features/chat/data/obtener-cartera";
import { herramientasCartera, textoCartera } from "@/features/chat/server/cartera";
import { textoInventario } from "@/features/expediente/domain/inventario";
import { herramientasExpediente } from "@/features/expediente/server/herramientas-expediente";
import { expedienteBuscable, type DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";
import { herramientaQueFalta } from "@/features/radicacion/server/herramienta-que-falta";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { MAX_CONTENIDO_NOTA } from "../nota";
import { herramientasArchivosHugo } from "./archivos-hugo";
import { guardarNotaDeClaude } from "./guardar-nota-claude";
import { herramientasCertificadosMcp } from "./herramientas-certificados";
import { herramientasIdeacionMcp } from "./herramientas-ideacion";
import { correr, DESAPARECIO, deProyecto, esquemaDe, porTramos, type HerramientaMcp } from "./herramienta-mcp";
import { lecturasDelProyecto, lecturasGenerales } from "./herramientas-lectura";

/** Las que Hugo ya tiene y no dependen de un proyecto: van tal cual. */
function directas(herramientas: ToolSet, titulos: Record<string, string>, externas: readonly string[] = []): HerramientaMcp[] {
  return Object.entries(titulos).map(([nombre, titulo]) => ({
    nombre,
    titulo,
    descripcion: herramientas[nombre].description as string,
    esquema: esquemaDe(herramientas[nombre]),
    externa: externas.includes(nombre),
    ejecutar: (entrada) => correr(herramientas[nombre], entrada),
  }));
}

const TITULOS_EXPEDIENTE = {
  buscarEnExpediente: "Buscar en el expediente",
  leerDocumentoExpediente: "Leer un documento del expediente",
  leerTablasExpediente: "Leer tablas del expediente",
  calcularTablasExpediente: "Calcular sobre tablas del expediente",
  cruzarTablasExpediente: "Cruzar tablas del expediente",
};

const lecturaDe = (documentos: readonly DocumentoConMetadatos[]): ToolSet =>
  herramientasExpediente({ ...expedienteBuscable(documentos), documentos });

function delExpediente(): HerramientaMcp[] {
  // Con el expediente vacío salen las mismas descripciones y esquemas.
  const modelo = lecturaDe([]);
  return Object.entries(TITULOS_EXPEDIENTE).map(([nombre, titulo]) =>
    deProyecto(
      { nombre, titulo, descripcion: modelo[nombre].description as string, esquema: esquemaDe(modelo[nombre]) },
      async (proyectoId, entrada) => correr(lecturaDe(await expedienteConMetadatos(proyectoId))[nombre], entrada),
    ),
  );
}

const TITULOS_ALCANCE = {
  leerAlcance: "Leer el alcance vigente",
  proponerAlcanceDesdeLibro: "Proponer el alcance con un Excel",
  proponerCambioAlcance: "Proponer un cambio de alcance",
} as const;

/** Las mismas de Hugo. Lo que proponen queda a nombre de quien conectó Claude y lo confirma una persona en la app. */
function delAlcance(): HerramientaMcp[] {
  const modelo: ToolSet = herramientasAlcance("", { origen: "claude", usuarioId: null });
  return Object.entries(TITULOS_ALCANCE).map(([nombre, titulo]) => {
    const h = deProyecto(
      { nombre, titulo, descripcion: modelo[nombre].description as string, esquema: esquemaDe(modelo[nombre]), escribe: nombre !== "leerAlcance" },
      (proyectoId, entrada, usuarioId) => correr((herramientasAlcance(proyectoId, { origen: "claude", usuarioId }) as ToolSet)[nombre], entrada),
    );
    return nombre === "leerAlcance" ? porTramos(h) : h;
  });
}

/**
 * Lo que Claude puede usar: las herramientas de lectura de Hugo, con el
 * proyecto como parámetro, lo que se ve en cada carpeta del escritorio, las
 * notas, la ideación, los certificados y el alcance. Solo escriben guardarNota,
 * idear, responderPreguntasIdea, entregarIdea, prepararCertificados, entregarCertificado y
 * las dos que proponen cambios de alcance. Ninguna cambia el presupuesto o el
 * modelo, ni aprueba algo que le toca a una persona.
 */
export function herramientasMcp(): HerramientaMcp[] {
  const cartera: ToolSet = herramientasCartera();
  return [
    {
      nombre: "verCartera",
      titulo: "Ver los proyectos",
      descripcion:
        "El resumen de todos los proyectos de Aliados Oxi: nombre, códigos BPIN e ID MGA, entidad, municipios, estado, modalidad, documentos y resultado de la última evaluación. " +
        "Empieza por aquí para saber cómo se llama un proyecto antes de usar las demás herramientas.",
      esquema: z.object({}),
      ejecutar: async () => textoCartera(await obtenerCartera()),
    },
    ...directas(cartera, { consultarProyecto: "Ver un proyecto y sus requisitos" }),
    deProyecto(
      { nombre: "queFalta", titulo: "Ver qué le falta a un proyecto", descripcion: herramientaQueFalta("").queFalta.description as string },
      (proyectoId) => correr(herramientaQueFalta(proyectoId).queFalta, {}),
    ),
    ...delAlcance(),
    ...lecturasDelProyecto(),
    ...herramientasArchivosHugo(),
    porTramos(deProyecto(
      {
        nombre: "leerPresupuesto",
        titulo: "Leer el presupuesto y el cronograma",
        descripcion: "El presupuesto y el cronograma vigentes de un proyecto: componentes, partidas, de dónde sale cada cifra, totales que calcula el código, alertas y lo que falta por confirmar.",
      },
      async (proyectoId) => {
        const contexto = await obtenerContextoFase(proyectoId);
        return contexto ? textoPresupuestoFase(contexto) : DESAPARECIO;
      },
    )),
    porTramos(deProyecto(
      {
        nombre: "leerModeloMga",
        titulo: "Leer el modelo MGA",
        descripcion:
          "El modelo MGA vigente de un proyecto: problema, causas y efectos, población, participantes, objetivos, cadena de valor, alternativas, riesgos, indicadores y beneficios, " +
          "con el respaldo de cada cifra, las observaciones de coherencia y la evaluación económica que calcula el código.",
      },
      async (proyectoId) => {
        const contexto = await obtenerContextoFase(proyectoId);
        if (!contexto) return DESAPARECIO;
        const modelo = contexto.modelo?.modelo;
        const sismo = modelo && { soporteTerritorio: modelo.soporteTerritorio ?? null, sitios: modelo.sitios };
        return `${await seccionModelo(contexto)}${sismo ? `\n\n=== SITIOS Y AFECTACIONES, COMPLETOS ===\n${JSON.stringify(sismo)}` : ""}`;
      },
    )),
    porTramos(deProyecto(
      {
        nombre: "verExpediente",
        titulo: "Ver los documentos del expediente",
        descripcion: "El inventario del expediente de un proyecto, por categoría y con el resumen de cada documento. Úsalo para saber qué hay y cómo se llama antes de leer o buscar.",
      },
      async (proyectoId) => textoInventario(await expedienteConMetadatos(proyectoId)),
    )),
    ...delExpediente(),
    deProyecto(
      {
        nombre: "guardarNota",
        titulo: "Guardar una nota en el proyecto",
        descripcion:
          "Guarda en el proyecto lo que se trabajó en esta conversación (un análisis, una conclusión, un borrador) como un chat nuevo que ve todo el equipo y que Hugo puede leer. " +
          "Úsala solo cuando la persona pida guardarlo. No cambia la ficha, el presupuesto, el modelo MGA ni los documentos, y no se puede borrar desde aquí. " +
          "Escribe la nota completa y entendible sin haber visto esta conversación, con el documento y la página de cada dato y lo que quedó por confirmar.",
        escribe: true,
        esquema: z.object({
          titulo: z.string().trim().min(3).max(120).describe("De qué trata, en pocas palabras."),
          contenido: z.string().trim().min(1).max(MAX_CONTENIDO_NOTA).describe("La nota en Markdown, sin imágenes."),
        }),
      },
      (proyectoId, entrada, usuarioId) => guardarNotaDeClaude({ proyectoId, usuarioId, titulo: entrada.titulo as string, contenido: entrada.contenido as string }),
    ),
    ...herramientasIdeacionMcp(),
    ...herramientasCertificadosMcp(),
    ...directas({ calcular: herramientaCalcular }, { calcular: "Calculadora" }),
    ...lecturasGenerales(),
    {
      nombre: "verIndiceBiblioteca",
      titulo: "Ver el índice de la biblioteca",
      descripcion:
        "El índice de la biblioteca de Aliados Oxi: normativa de Obras por Impuestos, listas de verificación, plantillas, modelos de certificados, ejemplos y conceptos, con el id para abrir cada uno con leerReferencia. " +
        "Para una pregunta concreta, buscarEnReferencia llega más rápido.",
      esquema: z.object({}),
      ejecutar: async () => indiceParaPrompt(await obtenerIndice(), { uso: "chat", modalidad: null, catalogo: null, linea: null }),
    },
    ...directas(
      cartera,
      {
        buscarEnReferencia: "Buscar en la biblioteca",
        leerReferencia: "Leer un documento de la biblioteca",
        consultar_precios_unitarios: "Consultar precios unitarios de obra",
        consultar_acuerdo_marco: "Consultar precios de dotación escolar",
        consultar_honorarios: "Consultar honorarios en SECOP II",
      },
      ["consultar_honorarios"],
    ),
  ];
}
