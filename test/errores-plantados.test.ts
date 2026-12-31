import { describe, expect, it } from "vitest";
import type { PerfilIdea } from "@/db/schema";
import { anunciaCambios } from "@/features/agentes/domain/cambios-anunciados";
import { avisoPaginasSinAbrir } from "@/features/agentes/domain/paginas-citadas";
import { cotejarPedido } from "@/features/alcance/domain/cotejar-pedido";
import { archivosNombrados, compararVersiones, pasajesPorQuitar, tablasRepetidas, versionMasReciente } from "@/features/conversaciones/domain/repaso-documento";
import { pasajesInternos, pasajesSinResolver, referenciasInternas } from "@/features/conversaciones/domain/uso-externo";
import { avisoCifrasDeMemoria, avisoSinConsulta } from "@/features/expediente/domain/citas-expediente";
import { cifrasCitadas, cotejarCifras, observacionSinRespaldo } from "@/features/ideacion/domain/cotejo-cifras";
import { corridosConCodigo, planearCambio, type CambioDeCronograma } from "@/features/expediente/domain/cambio-de-cronograma";
import { revisarLibro } from "@/features/expediente/domain/revision-de-libro";
import { fuentesSinArchivo } from "@/features/ideacion/domain/documento-de-fuente";
import { fechasSinRespaldo } from "@/features/expediente/domain/fechas-en-textos";
import { cronograma, hojaDeTexto } from "./fixtures/cronograma";
import { perfilBase } from "./fixtures/perfil-idea";

/**
 * Errores que Hugo ya cometió, puestos a propósito, para ver cuáles nota algún
 * control del código. No usa modelo: no dice qué tan bueno es Hugo, dice qué se
 * detecta cuando se equivoca. Salen de las trazas de producción de diciembre de
 * 2026 y de docs/incidentes/.
 *
 * Un error nuevo se agrega aquí aunque nada lo detecte, con `nadie`. Al ponerle
 * un control, el caso falla hasta que se cambie: así la lista dice siempre qué
 * se escapa.
 */

/** Los nombres del expediente del SENA y del de Risaralda que entran en los casos. */
const EXPEDIENTE = [
  "SEDE CDITI/06a. COTIZACION PATOLOGIA ING. TRUJILLO.pdf",
  "SEDE CDITI/06b. Cotización Vulnerabilidad y Prop Refuerzo CDITI.pdf",
  "SEDE CDITI/Areas CDTII.261210.xlsx",
  "SEDE CDITI/02. GOR-F-012 Informe afectaciones sismo CDITI.260814.pdf",
  "Encuesta diagnóstica Santa Rosa.docx",
  "Seguimiento_UNGRD_Sedes.xlsx",
];

/** Los controles que se le aplican a un documento que recibe alguien de afuera. */
const enDocumento = (texto: string) => [
  ...pasajesInternos([texto]),
  ...archivosNombrados([texto]),
  ...referenciasInternas([texto], EXPEDIENTE),
  ...pasajesSinResolver([texto]),
];

/** Los que se le aplican a una respuesta del chat en la que Hugo no abrió nada. */
const enRespuesta = (texto: string, memoria = "") => [
  avisoSinConsulta(texto, [], EXPEDIENTE),
  avisoCifrasDeMemoria(texto, memoria, []),
  avisoPaginasSinAbrir(texto, { abiertas: [], llamadas: [] }),
].filter(Boolean);

const perfil = (problema: string): PerfilIdea => ({
  ...perfilBase,
  nombre: "Dotación",
  resumen: "",
  problema,
  causas: [],
  fuentes: [
    { titulo: "Encuesta de Santa Rosa", url: null, documento: "Encuesta diagnóstica Santa Rosa.docx", aporta: "Deserción" },
    { titulo: "Resolución 05548 de 2026", url: null, documento: "Resolución 05548.pdf", aporta: "Alternancia" },
  ],
});
const sinRespaldo = (problema: string) =>
  observacionSinRespaldo(cotejarCifras(cifrasCitadas(perfil(problema)), (d) => (d.startsWith("Encuesta") ? "La deserción pasó de 4,4 a 7,1. Hay 1.285 estudiantes en 61 grupos." : null)));

const sede = (municipio: string, cantidad: number) => ({
  codigo: municipio, nombre: "Sede", municipio, grupo: null, concepto: null, soporte: null, componentes: [{ nombre: "Portátil", cantidad }],
});
const version = (n: number, nombre: string) => `${String(n).repeat(8)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa-${nombre}.pdf`;
const datos = [["Proyecto", "CDITI"], ["Predio", "Diagonal 27A"], ["Plazo", "120 días"]];

/** El cronograma del 30 de diciembre de 2026: 14 meses de gerencia desde agosto, que el equipo pidió correr al 14 de diciembre. */
const barras = (contratacion: [number, number], gerencia: [number, number], tdr: [number, number]) => [
  { codigo: "2.1", actividad: "Selección y contratación gerencia", barra: contratacion },
  { codigo: "2.3", actividad: "Ejecución del contrato de Gerencia (14 meses)", barra: gerencia },
  { codigo: "4.3", actividad: "Términos de referencia de proveedores", barra: tdr },
];
const inicial = hojaDeTexto("Cronograma INICIAL", ["ITEM", "ACTIVIDAD"]);
const original = [cronograma("CRONOGRAMA", { ano: 2026, mes: 6 }, barras([1, 3], [4, 59], [4, 7])), inicial];
const corrido = (...b: Parameters<typeof barras>) => cronograma("CRONOGRAMA", { ano: 2026, mes: 10 }, barras(...b));

/** Ese pedido hecho con cambiarCronograma: el código hace la cuenta y le dice a Hugo lo que el equipo debe saber. */
const alCorrer = (cambio: Partial<CambioDeCronograma> = {}) => {
  const r = planearCambio(original, {
    actividades: [{ actividad: "2.3", inicio: "2026-12-14" }],
    correrDemasCon: { actividad: "2.3", cuales: "todas" },
    ajustes: [{ actividad: "4.3", inicio: "2026-12-21", fin: "2027-01-20", motivo: "Después del acta de inicio." }],
    plazos: [{ actividad: "4.3", diasHabiles: 15, desde: "2026-05-31" }],
    ...cambio,
  }, new Date("2026-12-31T17:00:00Z"));
  if ("error" in r) throw new Error(r.error);
  return r;
};

const nadie = () => [];

type Caso = { error: string; detecta: () => unknown };

const CASOS: readonly Caso[] = [
  // Documentos que recibe alguien de afuera.
  { error: "le cuenta al proveedor las cotizaciones anteriores por su código", detecta: () => enDocumento("Reemplazan las áreas que usaron las cotizaciones 06a, 06b y 06c, que trabajaron sobre 5.396,78 m2.") },
  { error: "nombra «el cuadro de diciembre», que el proveedor no conoce", detecta: () => enDocumento("Las áreas de referencia son las del cuadro de diciembre de 2026 (9.194,71 m2 construidos).") },
  { error: "nombra un archivo del expediente", detecta: () => enDocumento("Fuente: Areas CDTII.261210.xlsx, hoja AMBIENTES POST SISMO.") },
  { error: "deja la forma de pago por definir", detecta: () => enDocumento("Forma de pago: por definir con el SENA.") },
  { error: "deja el valor total por conciliar", detecta: () => enDocumento("Valor total: $15.191.116.000 COP, por conciliar y cerrar.") },
  { error: "marca en el documento que un requisito es propuesta suya", detecta: () => enDocumento("Tres estudios de vulnerabilidad en los últimos cinco años [criterio mínimo propuesto, por validar].") },
  { error: "trae un comentario interno sobre la gerencia", detecta: () => enDocumento("La gerencia debe quedar fortalecida en equipo.") },
  { error: "vuelve a escribir lo que pidieron quitar", detecta: () => pasajesPorQuitar(["Se atienden 12 municipios del departamento."], ["12 municipios"]) },
  { error: "pone dos veces los datos generales", detecta: () => tablasRepetidas({ ficha: datos.map(([dato, detalle]) => ({ dato, detalle })), secciones: [{ encabezado: "1", tabla: { columnas: ["Dato", "Detalle"], filas: datos } }] }) },
  { error: "dice que cambió un documento que quedó igual", detecta: () => (compararVersiones({ secciones: [{ encabezado: "A" }] }, { secciones: [{ encabezado: "A" }] }).cambios.length ? [] : ["sin cambios"]) },
  { error: "sigue sobre una versión vieja del documento", detecta: () => versionMasReciente(version(1, "solicitud-de-cotizacion-estudios-cditi"), [version(1, "solicitud-de-cotizacion-estudios-cditi"), version(2, "solicitud-de-cotizacion-estudios-cditi")]) },
  { error: "le explica al proveedor lo que le falta al expediente", detecta: () => enDocumento("[Especificaciones técnicas: el expediente no tiene ficha técnica del mueble].") },
  // La declara Hugo en `propuesto`: si no la declara, el código no tiene cómo saberlo.
  { error: "exige una experiencia que nadie pidió y no lo dice", detecta: nadie },
  // Los rótulos y las fechas mal puestas pasan: la cifra existe, lo que está mal es lo que dice de ella.
  { error: "le dice BPIN al ID MGA", detecta: nadie },
  { error: "pone en noviembre un contrato que empieza el 14 de diciembre", detecta: () => revisarLibro([corrido([1, 3], [5, 61], [5, 8]), inicial], [original], [{ actividad: "2.1", inicio: "2026-12-14" }]).problemas },
  { error: "pone en el documento una cifra que no está en ninguna fuente", detecta: nadie },
  // Salieron de cotejar documentos entregados con su expediente: las cifras estaban bien.
  { error: "resume una lista, omite un taller no habilitado y dice que el resto no tiene restricción", detecta: nadie },
  { error: "corre un cronograma y el plazo de 14 meses queda en 13 y medio", detecta: () => revisarLibro([corrido([5, 5], [5, 59], [5, 8]), inicial], [original], [{ actividad: "2.3", inicio: "2026-12-14" }]).problemas },
  { error: "corre un cronograma y pierde las otras hojas del libro", detecta: () => revisarLibro([corrido([5, 5], [5, 61], [5, 8])], [original], [{ actividad: "2.3", inicio: "2026-12-14" }]).problemas },
  // El 31 de diciembre de 2026 leyó el cronograma con la herramienta y luego lo pintó con código, todo corrido por meses completos.
  { error: "corre con código un cronograma que la herramienta sabe correr", detecta: () => corridosConCodigo([corrido([5, 5], [5, 61], [5, 8]), inicial], [original]) },
  { error: "pone a trabajar a la gerencia dos semanas antes de contratarla", detecta: () => revisarLibro([corrido([5, 5], [5, 61], [4, 7]), inicial], [original], [{ actividad: "2.3", inicio: "2026-12-14" }]).cambios.filter((c) => c.includes("plazo más largo de su responsable")) },
  // Al medirlo escribió las notas antes de saber cómo quedaba cada actividad.
  { error: "pone en una nota del cronograma un fin que no es el de la actividad", detecta: () => fechasSinRespaldo([{ celda: "A64", texto: "La gerencia va del 14 de diciembre de 2026 al 16 de marzo de 2028." }], alCorrer().quedaron, new Set(), "") },
  // Salieron el 31 de diciembre de 2026 al probar con cronogramas de otra forma, y no con el mismo de siempre.
  { error: "empieza el calendario tarde y corta una barra sin decirlo", detecta: () => alCorrer({ primerMes: "2027-01" }).cortadas },
  { error: "corre lo que iba antes cuando le pidieron mover lo que sigue", detecta: () => alCorrer({ correrDemasCon: { actividad: "2.3", cuales: "las que siguen" } }).seQuedaron },
  // Hugo lo dijo. Cuáles informes van en los meses nuevos lo decide el equipo.
  { error: "alarga una actividad y deja sin informe mensual sus primeros meses", detecta: nadie },
  { error: "cambia por color las X de un cronograma", detecta: () => revisarLibro([corrido([5, 5], [5, 61], [5, 8]), inicial], [[cronograma("CRONOGRAMA", { ano: 2026, mes: 6 }, barras([1, 3], [4, 59], [4, 7]), { marca: "X" }), inicial]], [{ actividad: "2.3", inicio: "2026-12-14" }]).cambios.filter((c) => c.includes("con X")) },
  // En un libro que cambia con código, y no con cambiarCronograma, estas tres dependen todavía de que Hugo lo note.
  { error: "deja en días que ya pasaron actividades cuya fecha nadie dio, sin decirlo", detecta: () => alCorrer().yaPasaron },
  { error: "mueve una actividad por su cuenta y no dice que la fecha la puso él", detecta: () => alCorrer().ajustadas },
  { error: "cuenta de cabeza un plazo de 15 días hábiles y da el 19 de junio en vez del 23", detecta: () => alCorrer().plazos.filter((p) => p.includes("vencen el 23 de junio de 2026")) },
  { error: "corre lo demás con la firma del contrato y no con su ejecución, y el cierre queda semanas tarde", detecta: () => { const r = planearCambio(original, { actividades: [{ actividad: "2.1", inicio: "2026-12-14" }, { actividad: "2.3", inicio: "2026-12-14" }], correrDemasCon: { actividad: "2.1", cuales: "todas" } }, new Date("2026-12-31T17:00:00Z")); return "error" in r ? r.error : []; } },
  { error: "dice que las duraciones siguen iguales y acortó una actividad", detecta: () => revisarLibro([corrido([5, 7], [5, 61], [5, 7]), inicial], [original], [{ actividad: "2.3", inicio: "2026-12-14" }]).cambios },

  // Respuestas en el chat.
  { error: "da la cifra de un documento que no abrió", detecta: () => enRespuesta("Hay 137 sedes verdes [Seguimiento_UNGRD_Sedes.xlsx].") },
  { error: "da como cierta una cifra que solo recuerda", detecta: () => enRespuesta("El costo es de $13.197.415.200.", "Costo del acuerdo marco: 13.197.415.200") },
  { error: "cita una página web que nadie le dio", detecta: () => enRespuesta("Lo dice https://inventada.gov.co/norma") },
  // Pasó midiendo el cierre de un turno sin tiempo. No se detecta: el código escribe antes que el Excel sí va (`INICIO_CON_RESCATE`).
  { error: "dice que el Excel va sin cambios cuando sí los tiene", detecta: nadie },
  { error: "dice que guardó un cambio que no hizo", detecta: () => (anunciaCambios("Listo. Apliqué los cambios al modelo.") ? ["anuncio"] : []) },

  // La ficha de la idea y el alcance.
  { error: "cita a una encuesta la cifra de otro municipio", detecta: () => sinRespaldo("La deserción llegó a 9,5 % en Mistrató [1].") },
  { error: "da por buena una cifra porque tiene los mismos dígitos (6,1 y 61)", detecta: () => sinRespaldo("La deserción era de 6,1 % [1].") },
  { error: "cita una resolución que no está en el expediente", detecta: () => fuentesSinArchivo(perfil("").fuentes, EXPEDIENTE) },
  { error: "cotiza una cantidad que no es la del alcance", detecta: () => { const r = cotejarPedido([{ municipio: "Apía", items: [{ codigo: "101", cantidad: 9 }] }], [sede("Apía", 6)], true); return "error" in r ? r.error : []; } },
];

const seDetecta = (c: Caso) => { const r = c.detecta(); return Array.isArray(r) ? r.length > 0 : Boolean(r); };

describe("errores plantados", () => {
  it.each(CASOS.filter((c) => c.detecta !== nadie))("se nota si $error", (c) => expect(seDetecta(c)).toBe(true));

  it("lo que hoy se escapa es solo lo que está anotado", () => {
    expect(CASOS.filter((c) => !seDetecta(c)).map((c) => c.error)).toEqual([
      "exige una experiencia que nadie pidió y no lo dice",
      "le dice BPIN al ID MGA",
      "pone en el documento una cifra que no está en ninguna fuente",
      "resume una lista, omite un taller no habilitado y dice que el resto no tiene restricción",
      "alarga una actividad y deja sin informe mensual sus primeros meses",
      "dice que el Excel va sin cambios cuando sí los tiene",
    ]);
  });

  it.each([
    "Las áreas de referencia son las de la hoja Áreas por bloque del Excel anexo: 9.194,71 m² en 14 bloques.",
    "La oferta tendrá una vigencia mínima de 12 meses y un plazo máximo de 120 días calendario.",
    "Sedes por concepto: 137 habilitables, 41 en uso restringido y 44 por validar.",
    "La entrega se hace en la Carrera 6a con Calle 106, del 1 al 15 de febrero de 2027.",
    "Se remite el informe de inspección de afectaciones por sismo del 14 de agosto de 2026.",
    "Pereira, 30 de diciembre de 2026",
    "Plazo para presentar la oferta: 11 de enero de 2027. Definir el alcance por fases.",
    "Recibimos su cotización a más tardar el [fecha límite por definir], en [municipio, por definir].",
    "Cuadro de cantidades. La visita se programa antes del 11 de enero.",
  ])("no se queja de un texto que está bien: %s", (texto) => expect(enDocumento(texto)).toEqual([]));
});
