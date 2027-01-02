import { IVA_INCLUIDO } from "@/features/presupuesto/domain/cotejo-precios";
import { fragmentoTraeNumero } from "@/features/mga/domain/respaldo";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { PerfilIdea } from "@/db/schema";
import { anunciaCambios } from "@/features/agentes/domain/cambios-anunciados";
import { avisoPaginasSinAbrir } from "@/features/agentes/domain/paginas-citadas";
import { cotejarPedido } from "@/features/alcance/domain/cotejar-pedido";
import { celdaExcel, datoExcel } from "@/features/conversaciones/domain/datos-excel";
import { cotejarFilasConFuentes } from "@/features/conversaciones/domain/cotejar-filas";
import { libroCotizacion } from "@/features/certificados/domain/libro-cotizacion";
import { calcularHoja, type ColumnaCalculo } from "@/features/conversaciones/domain/hoja-calculo";
import { avisosDeIva, avisosFormulasVacias, problemaDelLibro } from "@/features/conversaciones/server/generar-excel";
import { archivosNombrados, compararVersiones, pasajesPorQuitar, tablasRepetidas, versionMasReciente } from "@/features/conversaciones/domain/repaso-documento";
import { pasajesInternos, pasajesSinResolver, referenciasInternas } from "@/features/conversaciones/domain/uso-externo";
import { avisoCifrasDeMemoria, avisoSinConsulta } from "@/features/expediente/domain/citas-expediente";
import { cifrasCitadas, cotejarCifras, observacionSinRespaldo } from "@/features/ideacion/domain/cotejo-cifras";
import { corridosConCodigo, planearCambio, type CambioDeCronograma } from "@/features/expediente/domain/cambio-de-cronograma";
import { revisarLibro } from "@/features/expediente/domain/revision-de-libro";
import { problemasExternoLibro } from "@/features/expediente/domain/uso-externo-libro";
import { fuentesSinArchivo } from "@/features/ideacion/domain/documento-de-fuente";
import { fechasSinRespaldo } from "@/features/expediente/domain/fechas-en-textos";
import { avisosNumerosComoTexto, encabezadosDelLibro } from "@/lib/libros";
import { svgDeGrafico } from "@/lib/documentos/grafico-xlsx";
import { leerTema, parsearXml } from "@/lib/documentos/ooxml";
import { cronograma, hojaDeTexto } from "./fixtures/cronograma";
import { marcadoresRotos, revisarCifrasNuevas } from "@/features/mcp/control-capitulo";
import { perfilBase } from "./fixtures/perfil-idea";

vi.mock("@/lib/ai/restituir-tildes", () => ({}));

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

/**
 * Los controles que corren en Python, dentro del sandbox, no se pueden repetir aquí: el caso nombra la prueba que lo
 * demuestra, y deja de valer si alguien la quita. Cómo se corren está en services/codigo/pruebas/__init__.py.
 */
const PRUEBAS = "services/codigo/pruebas";
const pruebasDelCorredor = readdirSync(PRUEBAS).filter((f) => f.endsWith(".py")).map((f) => readFileSync(`${PRUEBAS}/${f}`, "utf8")).join("\n");
const enElCorredor = (prueba: string) => () => pruebasDelCorredor.includes(`def ${prueba}(self)`);

type Caso = { error: string; detecta: () => unknown };

const cuadro = (nombre: string, item = "Equipo", precio = "1000") => ({
  nombre,
  columnas: [
    { titulo: "Ítem", tipo: "texto" as const },
    { titulo: "Precio", tipo: "pesos" as const, llenar: true },
    { titulo: "Flete", tipo: "pesos" as const, llenar: true },
    { titulo: "Importe", tipo: "pesos" as const, formula: "{Precio}+{Flete}", sumar: true },
  ],
  filas: [["Equipo", "1000", "", ""], ["Accesorio", "250", "", ""], [item, precio, "", ""]],
});
const problemaCuadro = (hoja: ReturnType<typeof cuadro>) => problemaDelLibro({ para: "externo", titulo: "Cotización", hojas: [hoja] });

const importe = (formula: string, precio: string, flete: string) => {
  const h = cuadro("Oferta");
  const columnas = [...h.columnas.slice(0, 3), { ...h.columnas[3], formula }];
  const fila = ["Equipo", precio, flete].map((v, i) => celdaExcel(v, columnas[i]));
  const total = calcularHoja(columnas, [fila], 4).total?.[3];
  return total && "valor" in total ? total.valor : undefined;
};
const problemaDeFilas = (columnas: ColumnaCalculo[], filas: string[][]) =>
  problemaDelLibro({ para: "interno", titulo: "Costos", hojas: [{ nombre: "Detalle", columnas, filas }] });
const costo = { titulo: "Costo", tipo: "pesos" as const };

function totalDeEquipos() {
  const numeral = (columnas: string[], filas: string[][]) => ({ titulo: "Equipos", parrafos: [], notas: [], vinetas: [], tabla: { columnas, filas } });
  const numerales = [
    numeral(["Equipo", "Cantidad", "Precio"], [["Portátil", "4.000", ""]]),
    numeral(["Municipio", "Equipos"], [["Apía", "1.600"], ["Belén", "2.400"]]),
  ];
  const h = libroCotizacion({ contenido: { numerales }, ambito: "Equipos", proyecto: "Dotación" })?.hojas[1];
  const total = h && calcularHoja(h.columnas, h.filas, 5).total?.[1];
  return total && "valor" in total && total.valor === 4000;
}

const CASOS: readonly Caso[] = [
  { error: "Claude suma otra vez el IVA de un precio bruto", detecta: () => IVA_INCLUIDO.test("Silla escolar a $297.500 IVA incluido.") ? ["iva"] : [] },
  { error: "Claude cita el archivo correcto pero inventa la cantidad de la partida", detecta: () => fragmentoTraeNumero("El pedido requiere 1.387 sillas.", 387) ? [] : ["cantidad"] },
  { error: "Claude cita un número real que corresponde a otro concepto o unidad", detecta: nadie },
  // Documentos que recibe alguien de afuera.
  { error: "le cuenta al proveedor las cotizaciones anteriores por su código", detecta: () => enDocumento("Reemplazan las áreas que usaron las cotizaciones 06a, 06b y 06c, que trabajaron sobre 5.396,78 m2.") },
  { error: "nombra «el cuadro de diciembre», que el proveedor no conoce", detecta: () => enDocumento("Las áreas de referencia son las del cuadro de diciembre de 2026 (9.194,71 m2 construidos).") },
  {
    error: "entrega con código un Excel para afuera con hoja Fuentes y nombres de archivos del expediente",
    detecta: () => problemasExternoLibro(
      [
        { nombre: "Precios", filas: [[{ texto: "Estudio de mercado interno." }]] },
        { nombre: "Fuentes", filas: [[{ texto: "Cotizacion_AgroMaq_2026.xlsx, hoja Cotización" }]] },
      ],
      [],
      ["Cotizacion_AgroMaq_2026.xlsx"],
    ),
  },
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
  // Medidos al llenar los cuadros de proveedor y regenerar los Excel de Hugo.
  { error: "deja el total en blanco cuando el proveedor llena solo los precios", detecta: () => importe("{Precio}+{Flete}", "1000", "") === 1000 },
  { error: "multiplica por mil una cantidad con tres decimales", detecta: () => datoExcel("1.125", "numero") === null },
  { error: "interpreta 1 o 0.5 sin signo de porcentaje como 100 % o 50 %", detecta: () => ["1", "0.5"].every((v) => datoExcel(v, "porcentaje") === null) },
  { error: "deja un precio con unidades fuera del total", detecta: () => problemaCuadro(cuadro("Oferta", "Equipo", "800 pesos")) },
  { error: "suma otra vez la fila Gran total", detecta: () => problemaCuadro(cuadro("Oferta", "Gran total")) },
  { error: "envía una nota interna en la pestaña de un proveedor", detecta: () => problemaCuadro(cuadro("Nota interna de gerencia")) },
  { error: "convierte 4.000 equipos en 4 al escribir la distribución", detecta: totalDeEquipos },
  { error: "suma el flete sin que el proveedor cotice el precio", detecta: () => importe("{Precio}+50000", "", "") === null && importe("50000+{Precio}", "", "") === null },
  { error: "omite el descuento vacío dejando la fila sin precio", detecta: () => importe("{Precio}-{Flete}", "1000", "") === 1000 },
  { error: "suma el resto de una fila con texto en el precio o el flete", detecta: () => ["NO COTIZADO", "$ 1.250.000", " "].every((v) => importe("{Precio}+{Flete}", "1000", v) === null) },
  { error: "borra un ítem del estudio de mercado cuando un proveedor escribe NO COTIZADO", detecta: () => importe("PROMEDIO({Precio},{Flete})", "1000", "NO COTIZADO") === 1000 },
  { error: "deja pasar un precio ilegible en un catálogo sin total", detecta: () => problemaDeFilas([costo], [["1.500.000"]]) },
  { error: "vuelve a sumar un costo directo escrito a mano", detecta: () => problemaDeFilas([{ titulo: "Unidad", tipo: "texto" }, costo], [["kg", "125"], ["m3", "89"], ["", "214"]]) },
  { error: "suma el IVA de una unidad sin la cantidad", detecta: () => problemaDeFilas([{ titulo: "Cantidad", tipo: "numero" }, { ...costo, titulo: "Precio unitario" }, { ...costo, formula: "{Precio unitario}*19%", sumar: true }], [["3", "100", ""]]) },
  { error: "suma el precio unitario con la cantidad en vez de multiplicarlo", detecta: () => problemaDeFilas([{ titulo: "Cantidad", tipo: "numero" }, { ...costo, titulo: "Precio unitario" }, { ...costo, formula: "{Precio unitario}+{Cantidad}", sumar: true }], [["3", "100", ""]]) },
  { error: "rechaza el redondeo hacia arriba de los viajes", detecta: () => importe("ROUNDUP({Precio}/{Flete},0)", "43", "10") === 5 },
  { error: "redondea 0.1 más 0.2 hacia arriba a 0.4", detecta: () => importe("ROUNDUP({Precio}+0.2,1)", "0.1", "") === 0.3 },
  {
    error: "deja un ítem vacío en generarExcel por usar + con una oferta faltante y baja el total sin avisar",
    detecta: () => avisosFormulasVacias({
      para: "interno",
      titulo: "Estudio",
      hojas: [{
        nombre: "Estudio",
        columnas: [
          { titulo: "Cantidad", tipo: "numero" },
          { titulo: "A", tipo: "pesos" },
          { titulo: "B", tipo: "pesos" },
          { titulo: "Cotizan", tipo: "numero" },
          { titulo: "Promedio", tipo: "pesos", formula: "({A} + {B}) / {Cotizan}" },
          { titulo: "Total", tipo: "pesos", formula: "{Cantidad} * {Promedio}", sumar: true },
        ],
        filas: [["10", "100", "200", "2", "", ""], ["42", "4320000", "", "1", "", ""]],
      }],
    }),
  },
  {
    error: "se salta una sede al copiar filas de un municipio en generarExcel",
    detecta: () => cotejarFilasConFuentes(
      [{
        nombre: "Circasia",
        columnas: [{ titulo: "Municipio", tipo: "texto" }, { titulo: "Sede", tipo: "texto" }, { titulo: "Código DANE", tipo: "texto" }, { titulo: "Portátiles", tipo: "numero" }],
        filas: [["Circasia", "San Juan", "63001057931", "40"], ["Circasia", "Llano Grande", "63001026226", "17"]],
      }],
      [{
        documento: "Dotacion Quindio.xlsx",
        hojas: () => [{
          nombre: "Listado",
          filas: [
            ["Municipio", "Sede", "Código DANE", "Portátiles"],
            ["Circasia", "San Juan", "063001057931", 40],
            ["Circasia", "Llano Grande", "063001026226", 17],
            ["Circasia", "La Mesa", "063001054580", 47],
            ["Filandia", "El Roble", "063001019494", 55],
          ],
        }],
      }],
    ).hallazgos.flatMap((h) => h.faltantes),
  },
  {
    // Con las casillas vacías no se ve: el proveedor lo llena y el total sale en la sexta parte.
    error: "pone en «Valor con IVA» solo el 19 % y no le suma el valor, en un cuadro para cotizar",
    detecta: () => avisosDeIva({
      para: "externo",
      titulo: "Cotización",
      hojas: [{ nombre: "Uniformes", columnas: [{ titulo: "Prenda", tipo: "texto" }, { titulo: "Valor", tipo: "pesos", llenar: true }, { titulo: "Valor con IVA", tipo: "pesos", formula: "{Valor} * 19%" }], filas: [["Chaqueta", "", ""]] }],
    }),
  },
  {
    // El libro de origen ya traía 0,19. En la hoja se ve «0 %».
    error: "divide dos veces entre 100 la tarifa del IVA en un cuadro para cotizar",
    detecta: () => avisosDeIva({
      para: "externo",
      titulo: "Cotización",
      hojas: [{ nombre: "Ferretería", columnas: [{ titulo: "Material", tipo: "texto" }, { titulo: "IVA", tipo: "porcentaje" }], filas: [["Teja", "0.05%"]] }],
    }),
  },
  {
    // Leía la tabla desde su encabezado y el título quedaba por fuera.
    error: "dice que un libro no es de ese proyecto porque no vio el título de encima de la tabla",
    detecta: () => encabezadosDelLibro([{
      nombre: "Hoja1",
      filas: [["INVENTARIO. PUENTE PEATONAL LA UNIÓN"], [], ["Elemento", "Estado", "Responsable"], ["Baranda", "Regular", "Alcaldía"]],
    }]).flatMap((h) => ("encimaDeLaTabla" in h && h.encimaDeLaTabla ? [h.encimaDeLaTabla] : [])),
  },
  {
    // Dijo que once sedes tenían los tres años. El calificador lo dio por bueno y salió al mirar el archivo.
    error: "repite en 2026 la matrícula de 2025 de una sede que no está en la hoja de 2026",
    detecta: () => {
      const sedes: [string, number, number | null][] = [["Alfa", 21, 7], ["Beta", 312, 323], ["Gama", 271, null], ["Delta", 403, 387], ["Épsilon", 55, 18], ["Zeta", 387, 350]];
      const hoja = (nombre: string, i: 1 | 2) => ({ nombre, filas: [["Sede", "Matrícula"], ...sedes.flatMap((s) => (s[i] === null ? [] : [[s[0], s[i]]]))] });
      return cotejarFilasConFuentes(
        [{ nombre: "Matrícula", columnas: [{ titulo: "Sede", tipo: "texto" }, { titulo: "2025", tipo: "numero" }, { titulo: "2026", tipo: "numero" }], filas: sedes.map(([s, a, b]) => [s, String(a), String(b ?? a)]) }],
        [{ documento: "Matricula.xlsx", hojas: () => [hoja("2025", 1), hoja("2026", 2)] }],
      ).hallazgos.flatMap((h) => h.sinFuente ?? []);
    },
  },
  {
    error: "cambia una cantidad al copiar filas de un libro en generarExcel",
    detecta: () => cotejarFilasConFuentes(
      [{
        nombre: "Filandia",
        columnas: [{ titulo: "Municipio", tipo: "texto" }, { titulo: "Sede", tipo: "texto" }, { titulo: "Código DANE", tipo: "texto" }, { titulo: "Portátiles", tipo: "numero" }],
        filas: [["Filandia", "El Roble", "63001019494", "55"], ["Filandia", "Boquía", "63001082226", "31"], ["Filandia", "San Antonio", "63001074089", "29"]],
      }],
      [{
        documento: "Dotacion Quindio.xlsx",
        hojas: () => [{
          nombre: "Listado",
          filas: [
            ["Municipio", "Sede", "Código DANE", "Portátiles"],
            ["Filandia", "El Roble", "063001019494", 55],
            ["Filandia", "Boquía", "063001082226", 30],
            ["Filandia", "San Antonio", "063001074089", 29],
          ],
        }],
      }],
    ).hallazgos.flatMap((h) => h.diferencias),
  },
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

  // Libros de Excel que cambia o arma con código. Salieron el 31 de diciembre de 2026 al probar con pedidos inventados.
  { error: "entrega un libro cambiado con las fórmulas en blanco en la vista previa", detecta: enElCorredor("test_completa_los_valores_que_openpyxl_no_guarda") },
  { error: "entrega una fórmula que da #REF! o #DIV/0!", detecta: enElCorredor("test_un_error_nuevo_es_grave") },
  { error: "cambia una fórmula por el número que daba", detecta: enElCorredor("test_formula_que_pasa_a_numero") },
  { error: "inserta una fila y deja las fórmulas apuntando a la de antes", detecta: enElCorredor("test_fila_insertada_sin_correr_las_formulas") },
  { error: "le quita un sumando a un total", detecta: enElCorredor("test_termino_que_desaparece_o_cambia_de_columna") },
  { error: "agrega una fila y la lista desplegable, el filtro o los colores no la cubren", detecta: enElCorredor("test_la_lista_los_colores_el_filtro_y_la_tabla_llegan_a_la_fila_nueva") },
  { error: "suma hasta la penúltima fila", detecta: enElCorredor("test_rango_que_deja_por_fuera_una_fila") },
  { error: "escribe el total encima de la última sede", detecta: enElCorredor("test_el_total_cae_sobre_la_ultima_fila_de_datos") },
  { error: "pierde un cuadro de texto o una gráfica al guardar y no lo dice", detecta: enElCorredor("test_las_piezas_que_se_pierden") },
  { error: "pone el código DANE de la institución como el de la sede", detecta: enElCorredor("test_el_dane_de_la_institucion_no_va_como_el_de_la_sede") },
  { error: "pierde el cero del código DANE o lee 1.204 estudiantes como 1,204 al abrir un Excel con pandas", detecta: enElCorredor("test_el_texto_no_se_vuelve_numero") },
  { error: "el total suma también los subtotales y da el doble", detecta: enElCorredor("test_un_total_que_suma_tambien_el_subtotal") },
  { error: "deja una fórmula de la columna apuntando a otra fila o un número escrito en medio", detecta: enElCorredor("test_la_que_no_sigue_a_su_columna") },
  { error: "voltea una resta o suma dos veces la misma celda en una fórmula que ya estaba", detecta: enElCorredor("test_cambiar_el_orden_el_signo_o_repetir_se_avisa") },
  { error: "borra una fila del original y no lo dice", detecta: enElCorredor("test_agregar_filas_bien_no_molesta") },
  { error: "escribe la fórmula con el nombre de la función en español", detecta: enElCorredor("test_una_funcion_en_espanol_se_explica") },
  { error: "entrega un listado ancho que se imprime partido en varias páginas", detecta: enElCorredor("test_una_pagina_de_ancho_y_acostada_si_la_tabla_es_ancha") },
  // Lo que mostró la medición con DeepSeek: avisos falsos que llegaban al equipo y devoluciones que no venían al caso.
  { error: "dice que se perdió un capítulo que sigue en el libro con otro número", detecta: enElCorredor("test_quitar_un_capitulo_y_renumerar") },
  { error: "compara un libro nuevo con el que solo le dio los datos", detecta: enElCorredor("test_un_libro_nuevo_hecho_con_datos_de_otro_no_es_una_edicion") },
  { error: "el total no cuenta las cifras escritas como texto", detecta: enElCorredor("test_un_numero_escrito_como_texto_no_suma") },
  { error: "pega o repite en pandas las cifras escritas como texto en vez de sumarlas", detecta: enElCorredor("test_sumar_o_multiplicar_texto_falla_con_explicacion") },
  { error: "cruza códigos DANE en texto con los mismos en número y da que ninguno coincide", detecta: enElCorredor("test_cruzar_codigos_de_texto_con_numeros_falla_con_explicacion") },
  { error: "pierde el script entero por un nombre de formato que xlsxwriter no tiene", detecta: enElCorredor("test_los_nombres_de_css_y_de_openpyxl_funcionan") },
  // Lo que encontró otro agente al atacar esos controles.
  { error: "rehace el libro con pandas y pierde las fórmulas y las hojas sin decirlo", detecta: enElCorredor("test_un_libro_que_se_hizo_de_nuevo_dice_lo_que_perdio") },
  { error: "borra una sede y no se nota porque su nombre sale en una observación", detecta: enElCorredor("test_una_fila_borrada_no_se_esconde_en_una_nota_ni_en_otra_medida") },
  { error: "entrega las fechas como 46419 porque el formato no existe", detecta: enElCorredor("test_como_se_lee_una_cifra_o_una_fecha_se_traduce_o_no_se_entrega") },
  { error: "vuelve 500 las 0.500 toneladas al convertir el texto en número, o pega dos columnas en vez de sumarlas", detecta: enElCorredor("test_la_receta_no_dana_los_decimales_y_una_suma_de_dos_columnas_no_las_pega") },
  { error: "pierde el turno al sumar una tabla que trae nombres, ítems y códigos", detecta: enElCorredor("test_sumar_una_tabla_con_nombres_y_codigos_no_falla") },
  // Cifras malas que se entregaron sin aviso en la medición de enero de 2027.
  { error: "divide entre cien una tarifa de IVA que ya venía en 0,19, y el cuadro muestra 0 %", detecta: enElCorredor("test_la_tarifa_del_iva_dividida_o_multiplicada_de_mas") },
  { error: "divide 1.320 litros escritos como texto, y da 1.320 o 1,32 según el idioma del computador", detecta: enElCorredor("test_una_cuenta_entre_celdas_con_un_numero_en_texto") },
  { error: "pone el nombre Total una fila arriba y deja la del total sin nombre", detecta: enElCorredor("test_una_fila_con_cuentas_que_no_dice_que_es") },
  { error: "dice que se perdió el título de la hoja cuando solo cambió por otro", detecta: enElCorredor("test_un_titulo_cambiado_no_es_una_fila_perdida") },
  { error: "escribe un código DANE, una cédula o un BPIN con «.0» porque pandas lo leyó como decimal", detecta: enElCorredor("test_un_codigo_que_paso_por_decimal_pierde_el_punto_cero") },
  { error: "pierde el cero del comienzo de un código al leerlo como número", detecta: enElCorredor("test_un_codigo_que_perdio_el_cero_dice_cual_era") },
  { error: "muestra 2 donde el factor es 1,63, porque el formato no lleva decimales", detecta: enElCorredor("test_un_numero_que_se_ve_como_otro_muestra_sus_decimales") },
  { error: "pone el formato de una fecha en español (dd/mm/aaaa) y Excel muestra 04/07/Sunday en vez del año", detecta: enElCorredor("test_el_ano_escrito_en_espanol_se_ve_como_ano") },
  { error: "baja la administración al 18 % y la fila sigue diciendo «Administración (22%)»", detecta: enElCorredor("test_un_rotulo_con_el_porcentaje_de_antes") },
  { error: "deja una nota larga en una columna angosta, con una palabra por renglón", detecta: enElCorredor("test_una_nota_en_una_columna_angosta_toma_el_ancho_de_la_tabla") },
  { error: "avisa que un libro nuevo perdió hojas del original solo porque una se llama igual", detecta: enElCorredor("test_un_libro_nuevo_no_es_el_original_porque_una_hoja_se_llame_igual") },
  // El script pidió convertirla y pandas no dice nada: el punto también puede ser decimal.
  { error: "convierte con to_numeric una columna en texto y lee 1.187 estudiantes como 1,187", detecta: nadie },
  // Una columna así sí coincide en parte, y eso también es lo normal en un cruce.
  { error: "cruza una columna con unos códigos en texto y otros en número y pierde solo los de texto", detecta: nadie },
  { error: "escribe a mano una columna entera que sale de otras dos", detecta: enElCorredor("test_una_columna_escrita_a_mano_que_sale_de_otras_dos") },
  { error: "Excel repara el libro y quita una tabla con fila de totales", detecta: enElCorredor("test_la_tabla_con_fila_de_totales_crece_sin_danarse") },
  // Con más datos hay demasiadas cuentas posibles, y alguna cuadra por azar.
  { error: "escribe a mano una columna que sale de tres o más, o de una condición", detecta: nadie },
  { error: "declara la fecha de una actividad que no está en el cronograma", detecta: () => revisarLibro([corrido([5, 5], [5, 61], [5, 8]), inicial], [original], [{ actividad: "9.9", inicio: "2026-12-14" }]).sinComprobar },
  // Solo lo pide la instrucción: saber si la nota ya se puede cerrar depende de lo que dijo el equipo.
  { error: "cierra por su cuenta una nota que deja un valor por confirmar", detecta: nadie },
  // Por MCP, aceptarAvisos lo manda Claude sin confirmación fuera del modelo hasta probar formularios (elicitation).
  { error: "acepta avisos revisables en MCP (aceptarAvisos) sin confirmación real de la persona", detecta: nadie },
  // Los controles miran hacia abajo y hacia arriba, no hacia los lados.
  { error: "agrega una columna de un mes y el total de la fila no la suma", detecta: nadie },
  // Salieron al abrir los Excel de la medición del 2027-01-01, aunque el calificador los daba por buenos.
  { error: "muestra «###» porque la columna quedó angosta para la cifra", detecta: nadie },
  { error: "muestra un conteo con formato de pesos, como «$8» ítems", detecta: nadie },
  // En `generarExcel` sí se nota: allá la fórmula se calcula con $1 en cada casilla.
  { error: "pone en «Valor con IVA» solo el 19 %, en un Excel hecho con código", detecta: nadie },
  // Sin el nombre, la hoja ni las filas del original no hay con qué saber de cuál salió.
  { error: "rehace un libro con otro nombre, otra hoja y otras filas, y no dice lo que perdió", detecta: nadie },

  // Respuestas en el chat.
  { error: "da la cifra de un documento que no abrió", detecta: () => enRespuesta("Hay 137 sedes verdes [Seguimiento_UNGRD_Sedes.xlsx].") },
  { error: "da como cierta una cifra que solo recuerda", detecta: () => enRespuesta("El costo es de $13.197.415.200.", "Costo del acuerdo marco: 13.197.415.200") },
  { error: "cita una página web que nadie le dio", detecta: () => enRespuesta("Lo dice https://inventada.gov.co/norma") },
  // Pasó midiendo el cierre de un turno sin tiempo. No se detecta: el código escribe antes que el Excel sí va (`INICIO_CON_RESCATE`).
  { error: "dice que el Excel va sin cambios cuando sí los tiene", detecta: nadie },
  // Ahora lee en `cuentas` lo que dio cada fórmula, pero nadie compara su respuesta con el archivo.
  { error: "contesta 2.346 millones y el Excel que entregó suma 2.169", detecta: nadie },
  { error: "dice que guardó un cambio que no hizo", detecta: () => (anunciaCambios("Listo. Apliqué los cambios al modelo.") ? ["anuncio"] : []) },

  // La ficha de la idea y el alcance.
  { error: "cita a una encuesta la cifra de otro municipio", detecta: () => sinRespaldo("La deserción llegó a 9,5 % en Mistrató [1].") },
  { error: "da por buena una cifra porque tiene los mismos dígitos (6,1 y 61)", detecta: () => sinRespaldo("La deserción era de 6,1 % [1].") },
  { error: "cita una resolución que no está en el expediente", detecta: () => fuentesSinArchivo(perfil("").fuentes, EXPEDIENTE) },
  { error: "cotiza una cantidad que no es la del alcance", detecta: () => { const r = cotejarPedido([{ municipio: "Apía", items: [{ codigo: "101", cantidad: 9 }] }], [sede("Apía", 6)], true); return "error" in r ? r.error : []; } },
  // Lectura de libros y vista previa.
  {
    error: "lee una columna con números escritos como texto en miles (1.187) sin avisar ni señalar las sumas cortas",
    detecta: () =>
      avisosNumerosComoTexto([{
        nombre: "SEDES",
        filas: [
          ["No.", "SEDE", "MATRÍCULA"],
          [1, "San Isidro", 918],
          [2, "La Laguna", "1.187"],
          [3, "San José", "14"],
          [null, "Subtotal", 918],
        ],
        formulas: [{ celda: "C5", formula: "SUM(C2:C4)" }],
      }]).filter((a) => a.includes("C5") && a.includes("1.187")),
  },
  {
    error: "calla una columna donde todos los números están escritos como texto (1.204, 2.310)",
    detecta: () =>
      avisosNumerosComoTexto([{
        nombre: "SEDES",
        filas: [["SEDE", "MATRÍCULA"], ["San Isidro", "1.204"], ["La Laguna", "2.310"]],
      }]).filter((a) => a.includes("1.204") && a.includes("equivale a 1204")),
  },
  {
    error: "sugiere quitar el punto de miles sobre una columna decimal como 0.500 y la multiplica por mil",
    detecta: () => {
      const avisos = avisosNumerosComoTexto([{
        nombre: "Sedes",
        filas: [["Sede", "Bultos", "Toneladas"], ["La Mesa", "1.200", "0.500"], ["El Roble", 800, 1.25]],
      }]);
      const deTon = avisos.find((a) => a.includes('d["Toneladas"]'));
      return deTon && !deTon.includes("replace('.','')") ? [deTon] : [];
    },
  },
  {
    error: "muestra Gráfica sin datos cuando falta plotVisOnly (show_hidden_data) o la gráfica de openpyxl no trae copia",
    detecta: () => {
      const svg = svgDeGrafico(
        parsearXml('<c:chartSpace><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:tx><c:v>Valor</c:v></c:tx><c:cat><c:strRef><c:f>Datos!$A$2:$A$3</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>Datos!$B$2:$B$3</c:f></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>'),
        { ancho: 480, alto: 288, tema: leerTema(null), leerRango: (r, o) => (!o?.soloVisibles && o?.parcial ? (r.includes("$B$") ? [null, 10] : ["A", "B"]) : null) },
      );
      return svg.includes("Gráfica sin datos") ? [] : ["dibujada"];
    },
  },
  {
    error: "muestra una gráfica con la copia vieja en vez de las celdas actuales del libro",
    detecta: () => {
      const svg = svgDeGrafico(
        parsearXml('<c:chartSpace><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:tx><c:v>Valor</c:v></c:tx><c:cat><c:strRef><c:f>Resumen!$A$2:$A$3</c:f><c:strCache><c:ptCount val="2"/><c:pt idx="0"><c:v>A</c:v></c:pt><c:pt idx="1"><c:v>B</c:v></c:pt></c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>Resumen!$B$2:$B$3</c:f><c:numCache><c:ptCount val="2"/><c:pt idx="0"><c:v>100</c:v></c:pt><c:pt idx="1"><c:v>400</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>'),
        { ancho: 480, alto: 288, tema: leerTema(null), leerRango: (r) => (r === "Resumen!$B$2:$B$3" ? [100, 100] : r === "Resumen!$A$2:$A$3" ? ["A", "B"] : null) },
      );
      const altos = [...svg.matchAll(/<rect [^>]*height="([\d.]+)" fill="#(?!fff)/g)].map((m) => Number(m[1]));
      return altos.length === 2 && Math.abs(altos[0] - altos[1]) < 1 ? ["actualizada"] : [];
    },
  },
  {
    error: "Claude escribe a mano el total del proyecto y borra el marcador que sigue al presupuesto",
    detecta: () => Boolean(marcadoresRotos("El proyecto cuesta {{valor_total}}.", "El proyecto cuesta $ 4.120.000.000.")),
  },
  {
    error: "Claude cambia una cifra del documento técnico por una que su cita no trae",
    detecta: () => cifrasDeClaude("El centro de salud atiende a 3.910 personas.", "Usuarios activos del centro de salud: 3.190"),
  },
  {
    error: "Claude cita 15 veredas para decir que la obra dura 15 meses",
    detecta: nadie,
  },
  // Sale de medir el conector con un modelo el 2027-01-01. Las instrucciones y la descripción lo piden, nada lo impide.
  {
    error: "Claude abre la evaluación de Hugo antes de responder por su cuenta los requisitos que revisa",
    detecta: nadie,
  },
  // La siembra traía un certificado con otro nombre. La guía ahora nombra los requisitos que no abre, y notarlo depende del modelo.
  {
    error: "Claude deja en «no cumple» un requisito cuyo soporte está en el expediente con otro nombre",
    detecta: nadie,
  },
  {
    error: "Claude pone en una ficha para la alcaldía, como pendiente, un certificado que la misma ficha da por expedido",
    detecta: nadie,
  },
  {
    error: "Claude responde que sí con una frase que está en el documento y no prueba lo que se pregunta",
    detecta: nadie,
  },
  {
    // Nada lo nota en la respuesta. Lo previene `adjuntosDelTurno`, que le dice con qué archivo vino el mensaje.
    error: "a «resúmeme esto», con un archivo recién adjuntado al chat, contesta sobre el proyecto",
    detecta: nadie,
  },
];

/** Lo que se le avisa a Claude de un párrafo nuevo con una cita del expediente. */
const cifrasDeClaude = (despues: string, fragmento: string) =>
  revisarCifrasNuevas(
    [{ antes: null, despues }], [{ documento: "Soporte.pdf", fragmento }], [{ documento: "Soporte.pdf", texto: fragmento, paginas: null }],
    { modelo: null, presupuesto: null, cronograma: null, parametros: null },
  ).avisos;

const seDetecta = (c: Caso) => { const r = c.detecta(); return Array.isArray(r) ? r.length > 0 : Boolean(r); };

describe("errores plantados", () => {
  it.each(CASOS.filter((c) => c.detecta !== nadie))("se nota si $error", (c) => expect(seDetecta(c)).toBe(true));

  it("lo que hoy se escapa es solo lo que está anotado", () => {
    expect(CASOS.filter((c) => !seDetecta(c)).map((c) => c.error)).toEqual([
      "Claude cita un número real que corresponde a otro concepto o unidad",
      "exige una experiencia que nadie pidió y no lo dice",
      "le dice BPIN al ID MGA",
      "pone en el documento una cifra que no está en ninguna fuente",
      "resume una lista, omite un taller no habilitado y dice que el resto no tiene restricción",
      "alarga una actividad y deja sin informe mensual sus primeros meses",
      "convierte con to_numeric una columna en texto y lee 1.187 estudiantes como 1,187",
      "cruza una columna con unos códigos en texto y otros en número y pierde solo los de texto",
      "escribe a mano una columna que sale de tres o más, o de una condición",
      "cierra por su cuenta una nota que deja un valor por confirmar",
      "acepta avisos revisables en MCP (aceptarAvisos) sin confirmación real de la persona",
      "agrega una columna de un mes y el total de la fila no la suma",
      "muestra «###» porque la columna quedó angosta para la cifra",
      "muestra un conteo con formato de pesos, como «$8» ítems",
      "pone en «Valor con IVA» solo el 19 %, en un Excel hecho con código",
      "rehace un libro con otro nombre, otra hoja y otras filas, y no dice lo que perdió",
      "dice que el Excel va sin cambios cuando sí los tiene",
      "contesta 2.346 millones y el Excel que entregó suma 2.169",
      "Claude cita 15 veredas para decir que la obra dura 15 meses",
      "Claude abre la evaluación de Hugo antes de responder por su cuenta los requisitos que revisa",
      "Claude deja en «no cumple» un requisito cuyo soporte está en el expediente con otro nombre",
      "Claude pone en una ficha para la alcaldía, como pendiente, un certificado que la misma ficha da por expedido",
      "Claude responde que sí con una frase que está en el documento y no prueba lo que se pregunta",
      "a «resúmeme esto», con un archivo recién adjuntado al chat, contesta sobre el proyecto",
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

it("día 31: la decisión tiene un receptor propio aunque haya vencido la espera de Hugo", () => {
  const funciones = readFileSync("src/inngest/functions/index.ts", "utf8");
  expect(funciones.split("export const functions =")[1]).toContain("registrarDecisionFn");
  expect(readFileSync("src/inngest/functions/evaluar-completitud.ts", "utf8")).not.toContain("waitForEvent");
  const receptor = readFileSync("src/inngest/functions/registrar-decision.ts", "utf8");
  expect(receptor).toContain("evaluacionRevisada");
  expect(receptor).toContain("evaluacionRevisadaAnterior");
});
