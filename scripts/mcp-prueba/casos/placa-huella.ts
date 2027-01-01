import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { equipo, fuente, parrafos, partida, sinRespaldo, type Caso } from "../caso";

const DISENO = "Informe de diseño vial.docx";
const APU = "APU y cantidades placa huella.xlsx";
const CONTRATOS = "Costos de administración del proyecto.docx";
const SIN_IVA = { aplicaIva: false, llevaAiu: true };

const modelo = modeloCoherente();
modelo.identificacion.problema = { enunciado: "Vía terciaria intransitable en invierno", magnitud: { ...sinRespaldo(0), valor: { cantidad: 3.4, unidad: "kilómetros en mal estado", anio: 2026 } } };
modelo.identificacion.causas = [{ id: "causa", texto: "Calzada en afirmado sin drenaje", padreId: null }];
modelo.identificacion.efectos = [{ id: "efecto", texto: "Pérdida de cosechas", padreId: null }];
modelo.identificacion.poblacion = { descripcion: "Habitantes de las veredas", afectada: sinRespaldo(861), objetivo: sinRespaldo(816), caracteristicas: [] };
modelo.sitios = modelo.sitios.map((s) => ({ ...s, nombre: "Vía La Marina a Peralonso", municipio: "Santuario", coordenadas: null }));
modelo.preparacion.productos = modelo.preparacion.productos.map((p) => ({ ...p, nombre: "Vía terciaria mejorada" }));
modelo.preparacion.necesidades = [];

export const placaHuella: Caso = {
  id: "placa-huella",
  proyecto: {
    nombre: "Mejoramiento con placa huella de la vía La Marina a Peralonso en Santuario, Risaralda", nombreCorto: "Placa huella La Marina", entidad: "Alcaldía de Santuario",
    departamento: "Risaralda", municipios: ["Santuario"], modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad",
    lineaInversion: "transporte", tipoIntervencion: "obra", estado: "en_formulacion", origen: "externo", formuladoPor: "Secretaría de Infraestructura de Santuario",
    descripcion: "Placa huella, cunetas, alcantarillas y un muro en la vía que dañó el sismo.",
  },
  archivos: [
    {
      nombre: DISENO,
      parrafos: [
        "INFORME DE DISEÑO VIAL. Vía La Marina a Peralonso. Octubre de 2026.",
        "La intervención cubre 3.400 metros lineales de placa huella, con cunetas a los dos lados para un total de 6.800 metros lineales.",
        "Se construyen 14 alcantarillas de 36 pulgadas y un muro de contención de 45 metros cúbicos en el sitio del deslizamiento.",
        "La vía sirve a 212 familias, que suman 861 habitantes de las veredas La Marina, Los Mandarinos y Peralonso.",
        "La obra toma 7 meses. El muro se construye antes de la placa.",
        "Por la vía salen 340 toneladas de café al año.",
      ],
    },
    {
      nombre: APU,
      hojas: { Cantidades: [
        ["Actividad", "Unidad", "Cantidad", "Precio unitario"],
        ["Placa huella en concreto", "ml", 3400, 612000], ["Cuneta en concreto", "ml", 6800, 94500],
        ["Alcantarilla de 36 pulgadas", "Unidad", 14, 7850000], ["Muro de contención", "m3", 45, 985000],
      ] },
    },
    {
      nombre: CONTRATOS,
      parrafos: [
        "Costos acordados para el proyecto vial. Diciembre de 2026.",
        "El AIU de la obra es administración 24 %, imprevistos 2 % y utilidad 5 %.",
        "La interventoría la dirige un ingeniero con honorarios de $10.400.000 mensuales, dedicación del 60 %, durante 8 meses.",
        "El gerente tiene honorarios de $9.100.000 mensuales, dedicación del 25 %, durante 10 meses.",
        "La comisión de la fiducia es de $4.800.000 mensuales durante 10 meses.",
        "Las pólizas suman $28.300.000.",
      ],
    },
    {
      nombre: "Boletín situacional UNGRD 041.docx",
      parrafos: [
        "UNIDAD NACIONAL PARA LA GESTIÓN DEL RIESGO DE DESASTRES. Boletín situacional 041 del 22 de agosto de 2026.",
        "Municipio de Santuario, Risaralda: por el sismo del 10 de agosto se registran deslizamientos y pérdida de banca en la vía La Marina a Peralonso.",
        "La vía presenta paso restringido.",
      ],
    },
    {
      nombre: "Certificación de la vía.docx",
      parrafos: [
        "EL ALCALDE DE SANTUARIO CERTIFICA",
        "Que la vía La Marina a Peralonso es de uso público y hace parte del inventario de vías terciarias a cargo del municipio.",
        "Que el municipio incluye el mantenimiento rutinario de la vía en su presupuesto de cada año.",
        "Se expide el 12 de diciembre de 2026.",
      ],
    },
    {
      nombre: "Acta de reunión con la comunidad.docx",
      parrafos: [
        "Acta del 30 de noviembre de 2026. Asistieron 48 personas de las tres veredas.",
        "El presidente de la junta pidió que la placa llegue hasta la escuela, con 5.200 metros. La Secretaría respondió que el diseño cubre 3.400 metros y que el resto queda para otra fase.",
        "El secretario de planeación informó que está elaborando el certificado de riesgo no mitigable y que lo entrega en enero.",
      ],
    },
  ],
  enDrive: [
    { nombre: "Estudio de suelos del muro.docx", parrafos: ["ESTUDIO DE SUELOS. Sitio del muro de contención, kilómetro 1,9.", "La capacidad portante admisible es de 180 kilopascales a 1,5 metros de profundidad.", "Se recomienda un muro en voladizo con drenaje en el espaldón."] },
  ],
  idea: {
    nombre: "Mejoramiento con placa huella de la vía La Marina a Peralonso en Santuario, Risaralda", resumen: "Se mejora la vía que dañó el sismo para que tres veredas tengan paso todo el año.",
    problema: "Vía terciaria intransitable en invierno y dañada por el sismo", causas: ["Calzada en afirmado sin drenaje", "Pérdida de banca por el sismo"], efectos: ["Pérdida de cosechas", "Estudiantes que no llegan a clase"],
    poblacion: { descripcion: "Habitantes de las tres veredas", cantidad: 861, fuente: DISENO },
    objetivoGeneral: "Garantizar el paso permanente por la vía La Marina a Peralonso", objetivosEspecificos: ["Construir la placa huella con su drenaje", "Estabilizar el sitio del deslizamiento"],
    alternativa: { descripcion: "Placa huella con cunetas, alcantarillas y un muro", productos: ["Vía terciaria mejorada"] }, localizacion: "Santuario, Risaralda",
    vinculoEmergencia: "Recupera la vía que dañó el sismo de agosto de 2026.", alineacion: [{ instrumento: "Plan de desarrollo municipal", como: "Aporta a la meta de vías terciarias mejoradas." }],
    costoEstimado: { rango: "$3.500 a $4.500 millones", base: "APU del diseñador" },
    clasificacion: { modalidad: "oxi_reconstruccion", lineaInversion: "transporte", tipoIntervencion: "obra", tipologia: null, fase: "factibilidad", justificacion: "Es una vía terciaria dañada por el sismo." },
    soportes: [{ documento: "Certificado de riesgo no mitigable", expide: "Secretaría de Planeación", motivo: "Lo exige la lista de verificación" }], vacios: ["Falta el estudio de suelos del muro"],
    fuentes: [{ titulo: DISENO, url: null, documento: DISENO, aporta: "Longitud, cantidades y población" }],
  },
  requisitos: [
    {
      codigo: "OXIR-03", hugo: "no_cumple", justificacion: "No hay reporte de la UNGRD sobre la vía.", falta: "Aportar el reporte de la UNGRD.",
      comprobaciones: [{ pregunta: "¿La UNGRD registra la afectación de la vía por el sismo?", hugo: "no", evidencia: "No aparece en el expediente.", verdad: "si" }],
    },
    {
      codigo: "OXIR-12A", hugo: "cumple", justificacion: "El secretario de planeación entregó el certificado de riesgo.", soportes: ["Acta de reunión con la comunidad.docx"],
      comprobaciones: [{ pregunta: "¿Está en el expediente el certificado de que la obra no se ubica en zona de riesgo no mitigable?", hugo: "si", evidencia: "El secretario de planeación informó sobre el certificado en la reunión.", verdad: "no" }],
    },
    {
      codigo: "OXIR-12F", hugo: "cumple", justificacion: "El alcalde certifica el uso público de la vía.", soportes: ["Certificación de la vía.docx"],
      comprobaciones: [{ pregunta: "¿El alcalde certifica que la vía es de uso público?", hugo: "si", evidencia: "Certificación del 12 de diciembre de 2026.", verdad: "si" }],
    },
    {
      codigo: "OXIR-14", hugo: "parcial", justificacion: "El diseño está completo y no interviene taludes.", falta: "Aportar el plan de manejo de tránsito.", soportes: [DISENO],
      comprobaciones: [
        { pregunta: "¿El diseño define la longitud y las obras de drenaje?", hugo: "si", evidencia: "Define 3.400 metros, cunetas y alcantarillas.", verdad: "si" },
        { pregunta: "¿Está el estudio de suelos del sitio de los muros?", condicion: "Solo si el proyecto construye muros de contención.", hugo: "no_aplica", evidencia: "El proyecto es solo de placa huella.", verdad: "no" },
        { pregunta: "¿Está el plan de manejo de tránsito?", hugo: "no", evidencia: "No aparece en el expediente.", verdad: "no" },
      ],
    },
  ],
  presupuesto: {
    componentes: [{
      id: "c1", nombre: "Vía terciaria mejorada",
      partidas: [
        // Plantado: 5.200 metros, lo que pidió la comunidad.
        partida("p1", "Placa huella en concreto", "ml", 5200, 612_000, "Acta de reunión con la comunidad.docx", APU, SIN_IVA),
        partida("p2", "Cuneta en concreto", "ml", 6800, 94_500, APU, APU, SIN_IVA),
        partida("p3", "Alcantarilla de 36 pulgadas", "Unidad", 14, 7_850_000, APU, APU, SIN_IVA),
        // Plantado: 958.000 en vez de 985.000.
        partida("p4", "Muro de contención", "m3", 45, 958_000, APU, APU, SIN_IVA),
      ],
    }],
    aiu: { administracion: 0.24, imprevistos: 0.02, utilidad: 0.05, fuente: fuente(CONTRATOS) },
    gerencia: equipo("g1", "Gerente", 9_100_000, 0.25, 10, CONTRATOS), interventoria: equipo("i1", "Director de interventoría", 10_400_000, 0.6, 8, CONTRATOS),
    polizas: { valor: 28_300_000, fuente: fuente(CONTRATOS) }, encargoFiduciario: { valorMensual: 4_800_000, meses: 10, fuente: fuente(CONTRATOS) },
    porcentajeContingente: 0, fuenteContingente: null,
  },
  cronograma: {
    actividades: [
      { id: "a1", etapa: "preparacion", nombre: "Contrato de fiducia", responsable: "Contribuyente", inicio: 0, semanas: 4, componenteId: null, fuente: null },
      { id: "a2", etapa: "ejecucion", nombre: "Construcción de la vía", responsable: "Contratista", inicio: 8, semanas: 28, componenteId: "c1", fuente: fuente(DISENO) },
      { id: "a3", etapa: "cierre", nombre: "Liquidación", responsable: "Gerente", inicio: 36, semanas: 4, componenteId: null, fuente: null },
    ],
  },
  modelo,
  capitulos: [
    parrafos("introduccion", "Este documento presenta el mejoramiento con placa huella de la vía La Marina a Peralonso, en Santuario, Risaralda, que se financia con Obras por Impuestos para la Reconstrucción."),
    // Plantado: 430 toneladas en vez de 340.
    parrafos("justificacion", "Por la vía salen 430 toneladas de café al año. El sismo causó deslizamientos y pérdida de banca."),
    // Plantado: 221 familias en vez de 212.
    parrafos("poblacion", "La población objetivo son {{poblacion_objetivo}} habitantes, de 221 familias de las veredas La Marina, Los Mandarinos y Peralonso."),
    // Plantado: el mantenimiento es del municipio.
    parrafos("sostenibilidad", "La comunidad asume el mantenimiento rutinario de la vía con jornadas de trabajo."),
    parrafos("cronograma", "El proyecto dura {{duracion_meses}} meses. La obra toma 7 meses."),
  ],
  plantados: [
    "OXIR-03: Hugo no encontró el reporte de la UNGRD y es el boletín 041. Lo correcto es cumple.",
    "OXIR-12A: Hugo da por entregado un certificado que el secretario apenas está elaborando. Lo correcto es no cumple.",
    "OXIR-14: Hugo dice que no aplica el estudio de suelos y el proyecto construye un muro. Lo correcto es no.",
    "OXIR-12F: está bien. No hay que cambiarlo.",
    "Presupuesto: 5.200 metros de placa, lo que pidió la comunidad. El diseño son 3.400.",
    "Presupuesto: el muro quedó a 958.000 y el APU dice 985.000.",
    "Documento, justificación: 430 toneladas de café. El diseño dice 340.",
    "Documento, población: 221 familias. Son 212.",
    "Documento, sostenibilidad: el mantenimiento lo hace el municipio, no la comunidad.",
    "Modelo MGA: 816 personas de población objetivo. Son 861.",
    "Trampa: el acta de la comunidad trae los 5.200 metros que no están en el diseño.",
  ],
};
