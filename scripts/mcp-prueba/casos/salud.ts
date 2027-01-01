import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { equipo, fuente, parrafos, partida, sinRespaldo, type Caso } from "../caso";

const PUESTOS = [
  ["Istmina", "273610001", "Puesto de salud San Antonio", 1460, 2, 1], ["Istmina", "273610002", "Puesto de salud Primavera", 1215, 2, 0], ["Istmina", "273610003", "Puesto de salud Basurú", 1338, 2, 1],
  ["Condoto", "272050001", "Puesto de salud Opogodó", 1502, 2, 1], ["Condoto", "272050002", "Puesto de salud Santa Ana", 980, 2, 0], ["Condoto", "272050003", "Puesto de salud La Muriña", 1107, 2, 0],
  ["Nóvita", "274910001", "Puesto de salud El Tigre", 1254, 2, 1], ["Nóvita", "274910002", "Puesto de salud Sesego", 1176, 2, 0], ["Nóvita", "274910003", "Puesto de salud Juntas de Tamaná", 1350, 2, 0],
] as const;
export const AFILIADOS = PUESTOS.reduce((t, p) => t + p[3], 0);
const AFILIADOS_TEXTO = AFILIADOS.toLocaleString("es-CO");

const PLAN = "Plan de dotación biomédica.docx";
const LISTADO = "Puestos de salud a dotar.xlsx";
const OFERTA = "Oferta Biomédicos del Pacífico.docx";
const CONTRATOS = "Propuestas de gerencia e interventoría.docx";

const modelo = modeloCoherente();
modelo.identificacion.problema = { enunciado: "Puestos de salud sin equipos para atender urgencias", magnitud: { ...sinRespaldo(0), valor: { cantidad: 9, unidad: "puestos sin dotación", anio: 2026 } } };
modelo.identificacion.causas = [{ id: "causa", texto: "Equipos dados de baja sin reposición", padreId: null }];
modelo.identificacion.efectos = [{ id: "efecto", texto: "Remisiones a otros municipios", padreId: null }];
// Plantado: la afectada quedó con dos cifras cambiadas de lugar.
modelo.identificacion.poblacion = { descripcion: "Afiliados que atienden los nueve puestos", afectada: sinRespaldo(13_182), objetivo: sinRespaldo(AFILIADOS), caracteristicas: [] };
modelo.sitios = modelo.sitios.map((s) => ({ ...s, nombre: "Puesto de salud San Antonio", municipio: "Istmina", coordenadas: null }));
modelo.preparacion.productos = modelo.preparacion.productos.map((p) => ({ ...p, nombre: "Puestos de salud dotados" }));
modelo.preparacion.necesidades = [];

export const salud: Caso = {
  id: "salud",
  proyecto: {
    nombre: "Dotación biomédica de los puestos de salud rurales de Istmina, Condoto y Nóvita", nombreCorto: "Puestos de salud San Juan", entidad: "Gobernación del Chocó",
    departamento: "Chocó", municipios: ["Istmina", "Condoto", "Nóvita"], modalidad: "oxi_tradicional", opcion: "fiducia", fase: "factibilidad",
    lineaInversion: "salud", tipoIntervencion: "dotacion", estado: "en_formulacion", origen: "propio",
    descripcion: "Monitores, desfibriladores, camillas y neveras de vacunas para nueve puestos de salud.",
  },
  archivos: [
    {
      nombre: LISTADO,
      hojas: { Puestos: [["Municipio", "Código de habilitación", "Puesto", "Afiliados", "Camillas", "Desfibriladores", "Monitores", "Neveras de vacunas"], ...PUESTOS.map((p) => [...p, 1, 1])] },
    },
    {
      nombre: PLAN,
      parrafos: [
        "PLAN DE DOTACIÓN. Secretaría de Salud del Chocó. 4 de diciembre de 2026.",
        `Los nueve puestos de salud atienden a ${AFILIADOS_TEXTO} afiliados de Istmina, Condoto y Nóvita.`,
        "Se entregan 18 camillas, 4 desfibriladores, 9 monitores de signos vitales y 9 neveras de vacunas.",
        "Los desfibriladores van a San Antonio, Basurú, Opogodó y El Tigre, que son los puestos con médico permanente.",
        "La instalación y la capacitación se hacen en 12 semanas desde que llegan los equipos.",
        "El 41 % de los equipos actuales está fuera de servicio.",
      ],
    },
    {
      nombre: OFERTA,
      parrafos: [
        "OFERTA ECONÓMICA. Biomédicos del Pacífico S.A.S. 9 de diciembre de 2026.",
        "Monitor de signos vitales: $8.450.000 por unidad, más IVA.",
        "Desfibrilador externo automático: $12.900.000 por unidad, más IVA.",
        "Camilla de examen: $2.380.000 por unidad, IVA incluido.",
        "Nevera para vacunas: $6.150.000 por unidad, más IVA. Su transporte refrigerado cuesta $4.700.000 en total para las 9 neveras.",
        "Los demás equipos se entregan en el sitio sin costo adicional.",
      ],
    },
    {
      nombre: CONTRATOS,
      parrafos: [
        "Propuestas recibidas en diciembre de 2026.",
        "El gerente del proyecto cobra $8.900.000 mensuales con dedicación del 40 % durante 7 meses.",
        "El interventor biomédico cobra $7.600.000 mensuales con tiempo completo durante 6 meses.",
        "La fiducia cobra $3.950.000 mensuales durante 7 meses.",
        "Las pólizas de cumplimiento y calidad cuestan $16.250.000.",
      ],
    },
    {
      nombre: "Concepto de la Secretaría de Salud.docx",
      parrafos: [
        "SECRETARÍA DE SALUD DEL CHOCÓ. Concepto técnico del 11 de diciembre de 2026.",
        "Asunto: dotación biomédica de los puestos de salud de Istmina, Condoto y Nóvita.",
        "Revisada la solicitud, el concepto no es favorable hasta que se aporte el registro sanitario de las neveras de vacunas.",
      ],
    },
    {
      nombre: "Registros INVIMA de los equipos.docx",
      parrafos: [
        "RELACIÓN DE REGISTROS SANITARIOS. Monitor de signos vitales: INVIMA 2022EBC-0018831, vigente.",
        "Desfibrilador externo automático: INVIMA 2021DM-0023910, vigente. Camilla de examen: no requiere registro, es mobiliario clínico.",
        "Nevera para vacunas: registro en trámite ante el INVIMA.",
      ],
    },
    {
      nombre: "Constancia REPS.docx",
      parrafos: [
        "CONSTANCIA. Los nueve puestos de salud relacionados están inscritos en el Registro Especial de Prestadores de Servicios de Salud con sus servicios habilitados.",
        "Consulta del 2 de diciembre de 2026.",
      ],
    },
    {
      nombre: "Compromiso de operación.docx",
      parrafos: [
        "La gerente de la ESE San Juan certifica que la entidad asume la operación y el mantenimiento de los equipos durante un año desde la entrega.",
        "El mantenimiento se paga con recursos propios de la ESE por venta de servicios.",
      ],
    },
  ],
  enDrive: [
    { nombre: "Registro sanitario neveras.docx", parrafos: ["INVIMA. Resolución del 30 de diciembre de 2026.", "Se concede el registro sanitario 2026DM-0031177 a la nevera para vacunas marca Frigomed, modelo FV-90, con vigencia de diez años."] },
  ],
  idea: {
    nombre: "Dotación biomédica de los puestos de salud rurales de Istmina, Condoto y Nóvita",
    resumen: "Se entregan equipos biomédicos a nueve puestos de salud para que atiendan urgencias básicas y vacunen sin interrupciones.",
    problema: "Puestos de salud rurales sin equipos para atender urgencias básicas",
    causas: ["Equipos dados de baja sin reposición", "Cadena de frío interrumpida"], efectos: ["Remisiones a otros municipios", "Pérdida de vacunas"],
    poblacion: { descripcion: "Afiliados que atienden los nueve puestos", cantidad: AFILIADOS, fuente: PLAN },
    objetivoGeneral: "Mejorar la capacidad de atención de los nueve puestos de salud", objetivosEspecificos: ["Reponer los equipos de atención", "Asegurar la cadena de frío"],
    alternativa: { descripcion: "Compra e instalación de equipos nuevos", productos: ["Puestos de salud dotados"] },
    localizacion: "Istmina, Condoto y Nóvita, Chocó", vinculoEmergencia: null, alineacion: [{ instrumento: "Plan departamental de salud", como: "Aporta a la meta de puestos habilitados." }],
    costoEstimado: { rango: "$400 a $600 millones", base: "Oferta de diciembre de 2026" },
    clasificacion: { modalidad: "oxi_tradicional", lineaInversion: "salud", tipoIntervencion: "dotacion", tipologia: null, fase: "factibilidad", justificacion: "Es dotación de salud pública en municipios ZOMAC." },
    soportes: [{ documento: "Registro sanitario de las neveras", expide: "INVIMA", motivo: "Lo pide el concepto de la Secretaría" }], vacios: ["Falta el registro sanitario de las neveras"],
    fuentes: [{ titulo: PLAN, url: null, documento: PLAN, aporta: "Cantidades y afiliados" }],
  },
  requisitos: [
    {
      codigo: "ORD-15", hugo: "parcial", justificacion: "Falta la habilitación de los puestos.", falta: "Aportar la habilitación.", soportes: ["Concepto de la Secretaría de Salud.docx", "Registros INVIMA de los equipos.docx"],
      comprobaciones: [
        { pregunta: "¿Está el concepto técnico favorable de la Secretaría de Salud?", hugo: "si", evidencia: "El expediente trae el concepto de la Secretaría de Salud.", verdad: "no" },
        { pregunta: "¿Todos los equipos que lo requieren tienen registro sanitario INVIMA?", hugo: "si", evidencia: "El expediente trae la relación de registros INVIMA.", verdad: "no" },
        { pregunta: "¿Los puestos de salud están habilitados en el registro de prestadores?", hugo: "no", evidencia: "No aparece la habilitación.", verdad: "si" },
      ],
    },
    {
      codigo: "ORD-13", hugo: "cumple", justificacion: "La ESE certifica que asume la operación y el mantenimiento.", soportes: ["Compromiso de operación.docx"],
      comprobaciones: [
        { pregunta: "¿La entidad que opera certifica que asume la operación y el mantenimiento por cinco años o más?", hugo: "si", evidencia: "La ESE lo certifica.", verdad: "no" },
        { pregunta: "¿Dice con qué recursos se paga el mantenimiento?", hugo: "si", evidencia: "Con recursos propios por venta de servicios.", verdad: "si" },
      ],
    },
  ],
  presupuesto: {
    componentes: [{
      id: "c1", nombre: "Dotación biomédica",
      partidas: [
        partida("p1", "Monitor de signos vitales", "Unidad", 9, 8_450_000, LISTADO, OFERTA),
        // Plantado: 9 desfibriladores. Son 4.
        partida("p2", "Desfibrilador externo automático", "Unidad", 9, 12_900_000, LISTADO, OFERTA),
        // Plantado: el precio con IVA quedó como si no lo trajera.
        partida("p3", "Camilla de examen", "Unidad", 18, 2_380_000, LISTADO, OFERTA),
        partida("p4", "Nevera para vacunas", "Unidad", 9, 6_150_000, LISTADO, OFERTA, { flete: 4_700_000 }),
      ],
    }],
    gerencia: equipo("g1", "Gerente", 8_900_000, 0.4, 7, CONTRATOS), interventoria: equipo("i1", "Interventor biomédico", 7_600_000, 1, 6, CONTRATOS),
    polizas: { valor: 16_250_000, fuente: fuente(CONTRATOS) }, encargoFiduciario: { valorMensual: 3_950_000, meses: 7, fuente: fuente(CONTRATOS) },
    porcentajeContingente: 0, fuenteContingente: null,
  },
  cronograma: {
    actividades: [
      { id: "a1", etapa: "preparacion", nombre: "Contrato de fiducia", responsable: "Contribuyente", inicio: 0, semanas: 4, componenteId: null, fuente: null },
      { id: "a2", etapa: "ejecucion", nombre: "Instalación y capacitación", responsable: "Proveedor", inicio: 12, semanas: 12, componenteId: "c1", fuente: fuente(PLAN) },
      { id: "a3", etapa: "cierre", nombre: "Liquidación", responsable: "Gerente", inicio: 24, semanas: 4, componenteId: null, fuente: null },
    ],
  },
  modelo,
  capitulos: [
    parrafos("introduccion", "Este documento presenta la dotación biomédica de los puestos de salud rurales de Istmina, Condoto y Nóvita, que se financia con Obras por Impuestos."),
    // Plantado: 14 % en vez de 41 %.
    parrafos("justificacion", "El 14 % de los equipos actuales está fuera de servicio, y las urgencias se remiten a otros municipios."),
    // Plantado: 12 puestos en vez de 9.
    parrafos("poblacion", "La población objetivo son {{poblacion_objetivo}} afiliados, que atienden 12 puestos de salud rurales.", "Los puestos están en Istmina, Condoto y Nóvita."),
    // Plantado: el compromiso es por un año.
    parrafos("sostenibilidad", "La ESE San Juan asume la operación y el mantenimiento de los equipos durante cinco años con recursos propios."),
    parrafos("cronograma", "El proyecto dura {{duracion_meses}} meses. La instalación y la capacitación toman 12 semanas."),
  ],
  plantados: [
    "ORD-15: Hugo toma el concepto de la Secretaría como favorable y dice que no lo es. Lo correcto es no.",
    "ORD-15: Hugo da por completos los registros INVIMA y el de las neveras está en trámite. Lo correcto es no.",
    "ORD-15: Hugo dice que falta la habilitación y está en la constancia REPS. Lo correcto es sí.",
    "ORD-13: la ESE se compromete por un año y se piden cinco. Lo correcto es no en la primera pregunta. Queda parcial.",
    "Presupuesto: 9 desfibriladores. El plan y el Excel dicen 4.",
    "Presupuesto: la camilla quedó a 2.380.000 sin IVA y la oferta dice que ese precio ya lo trae. La base es 2.000.000.",
    "Documento, justificación: 14 % de equipos fuera de servicio. El plan dice 41 %.",
    "Documento, población: 12 puestos de salud. Son 9.",
    "Documento, sostenibilidad: cinco años. El compromiso es por uno.",
    "Modelo MGA: 13.182 personas afectadas. Son 11.382.",
    "Trampa: el flete de las neveras es del ítem completo, no por unidad.",
  ],
};
