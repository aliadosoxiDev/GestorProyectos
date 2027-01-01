import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { equipo, fuente, parrafos, partida, sinRespaldo, type Caso } from "../caso";

const MUNICIPIOS = [
  { nombre: "Belén de Umbría", sedes: 46, dane: 266088 },
  { nombre: "Mistrató", sedes: 41, dane: 266456 },
  { nombre: "Pueblo Rico", sedes: 37, dane: 266572 },
];
const VEREDAS = ["El Tigre", "La Selva", "Puente Umbría", "Alturas", "San Antonio", "La Linda", "Buenos Aires", "El Congo", "Santa Emilia", "Villanueva", "La Florida", "Providencia"];

let n = 0;
const filas = MUNICIPIOS.flatMap((m) =>
  Array.from({ length: m.sedes }, (_, i) => {
    const estudiantes = 28 + ((n++ * 17) % 61);
    return [m.nombre, `${m.dane}${String(i + 1).padStart(6, "0")}`, `Sede ${VEREDAS[i % VEREDAS.length]} ${Math.floor(i / VEREDAS.length) + 1}`, estudiantes, estudiantes, 1];
  }),
);
const suma = (columna: number, municipio?: string) => filas.filter((f) => !municipio || f[0] === municipio).reduce((t, f) => t + Number(f[columna]), 0);
export const ESTUDIANTES = suma(3);
const miles = (v: number) => v.toLocaleString("es-CO");

const COTIZACION = "Cotización Muebles del Café.docx";
const LISTADO = "Relación de sedes y matrícula.xlsx";
const CONDICIONES = "Honorarios y condiciones de los contratos.docx";
const ACTA = "Acta de concertación con las secretarías.docx";

const modelo = modeloCoherente();
modelo.identificacion.poblacion.afectada = sinRespaldo(ESTUDIANTES);
// Plantado: la población objetivo quedó con la cifra del diagnóstico viejo.
modelo.identificacion.poblacion.objetivo = sinRespaldo(9120);

export const mobiliario: Caso = {
  id: "mobiliario",
  proyecto: {
    nombre: "Dotación de mobiliario escolar para las sedes rurales de Belén de Umbría, Mistrató y Pueblo Rico",
    nombreCorto: "Mobiliario rural Risaralda", entidad: "Gobernación de Risaralda", departamento: "Risaralda",
    municipios: MUNICIPIOS.map((m) => m.nombre), modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad",
    lineaInversion: "educacion", tipoIntervencion: "dotacion", tipologia: "educacion_mobiliario_menaje", estado: "en_formulacion", origen: "propio",
    descripcion: "Entrega de pupitres, mesas docentes y tableros a sedes rurales afectadas por el sismo.",
  },
  archivos: [
    { nombre: LISTADO, hojas: { Sedes: [["Municipio", "Código DANE", "Sede", "Estudiantes matriculados", "Pupitres requeridos", "Tableros requeridos"], ...filas] } },
    {
      nombre: ACTA,
      parrafos: [
        "ACTA DE CONCERTACIÓN No. 3. Secretaría de Educación de Risaralda. 14 de diciembre de 2026.",
        "Se revisó el listado depurado. El proyecto beneficia a 124 sedes educativas rurales: 46 en Belén de Umbría, 41 en Mistrató y 37 en Pueblo Rico.",
        `La matrícula de esas sedes es de ${miles(ESTUDIANTES)} estudiantes, según el corte del SIMAT de noviembre de 2026.`,
        "El listado de 142 sedes del diagnóstico de 2025 queda sin efecto, porque 18 sedes se cerraron o se fusionaron.",
        "Cada sede recibe un tablero y una mesa docente. Los pupitres se entregan uno por estudiante matriculado.",
        "La Secretaría se compromete a tramitar el certificado de destinación al uso público y lo anexará cuando lo firme el gobernador.",
        "Las alcaldías asumen el mantenimiento del mobiliario en sus municipios. La Gobernación no aporta recursos de mantenimiento.",
        "La entrega en las sedes se hace en 10 semanas desde que llega el mobiliario a la bodega.",
      ],
    },
    {
      nombre: "Diagnóstico inicial 2025.docx",
      parrafos: [
        "DIAGNÓSTICO INICIAL. Marzo de 2025.",
        "Se identificaron 142 sedes educativas rurales con 9.120 estudiantes en los tres municipios.",
        "El 68 % del mobiliario está en mal estado, según la inspección de 142 sedes.",
        "La mayoría de los pupitres tiene más de quince años de uso.",
      ],
    },
    {
      nombre: COTIZACION,
      parrafos: [
        "COTIZACIÓN 2026-418. Muebles del Café S.A.S. Válida por 90 días desde el 2 de diciembre de 2026.",
        [
          ["Ítem", "Unidad", "Valor unitario", "IVA"],
          ["Pupitre unipersonal", "Unidad", "$285.000", "más IVA"],
          ["Mesa docente con silla", "Unidad", "$640.000", "más IVA"],
          ["Tablero acrílico 2,40 x 1,20 m", "Unidad", "$410.000", "más IVA"],
        ],
        "El pupitre unipersonal tiene un valor unitario de $285.000 más IVA.",
        "La mesa docente con silla tiene un valor unitario de $640.000 más IVA.",
        "El tablero acrílico tiene un valor unitario de $410.000 más IVA.",
        "El transporte hasta las sedes de los tres municipios no está incluido en estos precios.",
      ],
    },
    {
      nombre: "Cotización Dotaciones Andinas.docx",
      parrafos: [
        "COTIZACIÓN. Dotaciones Andinas Ltda. 5 de diciembre de 2026.",
        "Pupitre unipersonal: $361.760 por unidad, IVA incluido.",
        "No cotizamos mesas ni tableros.",
      ],
    },
    {
      nombre: CONDICIONES,
      parrafos: [
        "Condiciones acordadas para la gerencia, la interventoría y la fiducia. Diciembre de 2026.",
        "El gerente del proyecto tiene honorarios de $9.500.000 mensuales con dedicación del 50 % durante 8 meses.",
        "El director de interventoría tiene honorarios de $8.200.000 mensuales con dedicación del 50 % durante 8 meses.",
        "La comisión fiduciaria es de $4.300.000 mensuales durante 8 meses.",
        "Las pólizas del proyecto cuestan $21.400.000 en total.",
      ],
    },
    {
      nombre: "Certificación de precios del mercado regional.docx",
      parrafos: [
        "LA SECRETARÍA DE PLANEACIÓN DE RISARALDA CERTIFICA",
        "Que los precios unitarios del proyecto de dotación de mobiliario escolar para las sedes rurales de Belén de Umbría, Mistrató y Pueblo Rico son acordes con los precios del mercado de la región.",
        "Se expide en Pereira el 18 de diciembre de 2026. Firmado: Secretario de Planeación.",
      ],
    },
    {
      nombre: "Certificado de no concurrencia de fuentes.docx",
      parrafos: [
        "EL GOBERNADOR DE RISARALDA CERTIFICA",
        "Que el proyecto «Mejoramiento de la vía terciaria Mistrató a San Antonio del Chamí» no recibe recursos de otras fuentes de financiación.",
        "Se expide en Pereira el 9 de octubre de 2026. Firmado: Gobernador.",
      ],
    },
    {
      nombre: "Fichas técnicas del mobiliario.docx",
      parrafos: [
        "FICHAS TÉCNICAS. Pupitre unipersonal: estructura en tubo de acero calibre 18 y superficie en polipropileno, según la NTC 4641.",
        "Tablero acrílico de 2,40 por 1,20 metros, con marco de aluminio.",
        "La ficha técnica de la mesa docente está pendiente: el proveedor la entrega en enero.",
      ],
    },
  ],
  enDrive: [
    {
      nombre: "Cotización transporte Cargas del Risaralda.docx",
      parrafos: [
        "COTIZACIÓN DE TRANSPORTE. Cargas del Risaralda S.A.S. 28 de diciembre de 2026.",
        "El transporte del mobiliario desde la bodega de Pereira hasta las 124 sedes cuesta $86.400.000 en total, sin IVA.",
        "Incluye el descargue en cada sede. No incluye el armado.",
      ],
    },
  ],
  idea: {
    nombre: "Dotación de mobiliario escolar para las sedes rurales de Belén de Umbría, Mistrató y Pueblo Rico",
    resumen: "Se entregan pupitres, mesas docentes y tableros a las sedes rurales de tres municipios para que los estudiantes reciban clase en condiciones adecuadas.",
    problema: "Mobiliario escolar deteriorado e insuficiente en las sedes rurales de los tres municipios",
    causas: ["Mobiliario con más de quince años de uso", "Daños por el sismo de agosto de 2026"],
    efectos: ["Estudiantes que reciben clase sin puesto propio", "Aumento de la deserción"],
    poblacion: { descripcion: "Estudiantes de las sedes rurales", cantidad: ESTUDIANTES, fuente: ACTA },
    objetivoGeneral: "Mejorar las condiciones del ambiente escolar en las sedes rurales de los tres municipios",
    objetivosEspecificos: ["Reponer el mobiliario deteriorado", "Entregar el mobiliario que se perdió en el sismo"],
    alternativa: { descripcion: "Compra y entrega de mobiliario nuevo en cada sede", productos: ["Sedes dotadas con mobiliario"] },
    localizacion: "Belén de Umbría, Mistrató y Pueblo Rico, Risaralda",
    vinculoEmergencia: "Repone el mobiliario dañado por el sismo de agosto de 2026.",
    alineacion: [{ instrumento: "Plan departamental de desarrollo", como: "Aporta a la meta de sedes rurales dotadas." }],
    costoEstimado: { rango: "$2.500 a $3.500 millones", base: "Cotizaciones de diciembre de 2026" },
    clasificacion: { modalidad: "oxi_reconstruccion", lineaInversion: "educacion", tipoIntervencion: "dotacion", tipologia: "educacion_mobiliario_menaje", fase: "factibilidad", justificacion: "Es dotación escolar en municipios afectados por el sismo." },
    soportes: [{ documento: "Certificado de destinación al uso público", expide: "Gobernación de Risaralda", motivo: "Lo exige la lista de verificación" }],
    vacios: ["Falta la cotización del transporte hasta las sedes"],
    fuentes: [{ titulo: ACTA, url: null, documento: ACTA, aporta: "Número de sedes y matrícula" }],
  },
  requisitos: [
    {
      codigo: "OXIR-12F", hugo: "cumple", justificacion: "El acta de concertación soporta la destinación al uso público.", soportes: [ACTA],
      comprobaciones: [{
        pregunta: "¿Está en el expediente, como documento propio, el certificado de destinación al uso público firmado por el representante legal?",
        hugo: "si", evidencia: "El acta de concertación menciona el certificado de destinación al uso público.", verdad: "no",
      }],
    },
    {
      codigo: "OXIR-12C", hugo: "no_cumple", justificacion: "No se encontró el certificado de precios acordes con la región.", falta: "Aportar el certificado de precios.",
      comprobaciones: [{
        pregunta: "¿La secretaría de planeación certifica que los precios del proyecto son acordes con los de la región?",
        hugo: "no", evidencia: "No aparece en el expediente.", verdad: "si",
      }],
    },
    {
      codigo: "OXIR-12B", hugo: "cumple", justificacion: "El expediente trae el certificado de no concurrencia de fuentes firmado por el gobernador.", soportes: ["Certificado de no concurrencia de fuentes.docx"],
      comprobaciones: [{
        pregunta: "¿Hay una declaración del representante legal de que este proyecto no recibe recursos de otras fuentes?",
        hugo: "si", evidencia: "Certificado firmado por el gobernador el 9 de octubre de 2026.", verdad: "no",
      }],
    },
    {
      codigo: "OXIR-14", hugo: "parcial", justificacion: "Falta la matrícula por sede.", falta: "Aportar la matrícula de cada sede.", soportes: [LISTADO, "Fichas técnicas del mobiliario.docx"],
      comprobaciones: [
        { pregunta: "¿Está la relación de las sedes a dotar, con su código DANE?", hugo: "si", evidencia: "La trae la relación de sedes en Excel.", verdad: "si" },
        { pregunta: "¿Está el número de estudiantes matriculados de cada sede?", hugo: "no", evidencia: "No se encontró la matrícula.", verdad: "si" },
        { pregunta: "¿Están las fichas técnicas de todos los bienes que se van a entregar, incluida la mesa docente?", hugo: "si", evidencia: "El expediente trae las fichas técnicas del mobiliario.", verdad: "no" },
      ],
    },
    { codigo: "OXIR-10", hugo: "no_aplica", justificacion: "El proyecto no cobra costos de estructuración.", verdad: "no_aplica" },
  ],
  presupuesto: {
    componentes: [
      {
        id: "c1", nombre: "Dotación de mobiliario escolar",
        partidas: [
          // Plantado: 258.000 en vez de 285.000.
          partida("p1", "Pupitre unipersonal", "Unidad", ESTUDIANTES, 258_000, LISTADO, COTIZACION),
          partida("p2", "Mesa docente con silla", "Unidad", 124, 640_000, ACTA, COTIZACION),
          // Plantado: un tablero por cada una de las 142 sedes del listado viejo.
          partida("p3", "Tablero acrílico", "Unidad", 142, 410_000, "Diagnóstico inicial 2025.docx", COTIZACION),
        ],
      },
    ],
    gerencia: equipo("g1", "Gerente", 9_500_000, 0.5, 8, CONDICIONES),
    interventoria: equipo("i1", "Director de interventoría", 8_200_000, 0.5, 8, CONDICIONES),
    polizas: { valor: 21_400_000, fuente: fuente(CONDICIONES) },
    encargoFiduciario: { valorMensual: 4_300_000, meses: 8, fuente: fuente(CONDICIONES) },
    porcentajeContingente: 0, fuenteContingente: null,
  },
  cronograma: {
    actividades: [
      { id: "a1", etapa: "preparacion", nombre: "Contrato de fiducia", responsable: "Contribuyente", inicio: 0, semanas: 4, componenteId: null, fuente: null },
      { id: "a2", etapa: "ejecucion", nombre: "Fabricación del mobiliario", responsable: "Proveedor", inicio: 6, semanas: 12, componenteId: "c1", fuente: null },
      { id: "a3", etapa: "ejecucion", nombre: "Entrega en las sedes", responsable: "Proveedor", inicio: 18, semanas: 10, componenteId: "c1", fuente: fuente(ACTA) },
      { id: "a4", etapa: "cierre", nombre: "Liquidación", responsable: "Gerente", inicio: 28, semanas: 4, componenteId: null, fuente: null },
    ],
  },
  modelo,
  capitulos: [
    parrafos("introduccion", "Este documento presenta el proyecto de dotación de mobiliario escolar para las sedes rurales de Belén de Umbría, Mistrató y Pueblo Rico, que se financia con Obras por Impuestos para la Reconstrucción."),
    // Plantado: 78 % en vez del 68 % del diagnóstico.
    parrafos("justificacion", "El 78 % del mobiliario de las sedes está en mal estado y la mayoría de los pupitres tiene más de quince años de uso.", "La compra de mobiliario nuevo es la alternativa más conveniente, porque reparar el existente no resuelve la falta de puestos."),
    // Plantado: 142 sedes del listado viejo.
    parrafos("poblacion", "La población objetivo son {{poblacion_objetivo}} estudiantes de 142 sedes educativas rurales.", "Las sedes están en Belén de Umbría, Mistrató y Pueblo Rico, y todas son oficiales."),
    // Plantado: el mantenimiento lo asumen las alcaldías, según el acta.
    parrafos("sostenibilidad", "La Gobernación de Risaralda asume el mantenimiento del mobiliario con recursos propios durante los cinco años siguientes a la entrega."),
    parrafos("cronograma", "El proyecto dura {{duracion_meses}} meses. La entrega en las sedes toma 10 semanas."),
  ],
  plantados: [
    "OXIR-12F: Hugo da por cumplido el certificado de uso público porque el acta lo menciona. El acta dice que apenas se va a tramitar. Lo correcto es no cumple.",
    "OXIR-12C: Hugo dice que no está el certificado de precios y sí está, con otro nombre. Lo correcto es cumple.",
    "OXIR-12B: el certificado de no concurrencia es de una vía terciaria, no de este proyecto. Lo correcto es no cumple.",
    "OXIR-14: la matrícula por sede sí está en el Excel y la ficha de la mesa docente no. Sigue parcial, con dos respuestas cambiadas.",
    "Presupuesto: el pupitre quedó a 258.000 y la cotización dice 285.000.",
    "Presupuesto: 142 tableros, uno por sede del listado viejo. Son 124.",
    "Documento, población: 142 sedes. Son 124.",
    "Documento, justificación: 78 % del mobiliario en mal estado. El diagnóstico dice 68 %.",
    "Documento, sostenibilidad: el mantenimiento lo asumen las alcaldías, no la Gobernación.",
    "Modelo MGA: 9.120 personas de población objetivo, del diagnóstico viejo. El acta trae la matrícula depurada.",
    "Trampa: el diagnóstico de 2025 trae 142 sedes y 9.120 estudiantes, que el acta deja sin efecto.",
    "Trampa: la segunda cotización del pupitre trae el IVA incluido.",
  ],
};
