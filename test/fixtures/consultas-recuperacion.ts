/**
 * Preguntas de formuladores sobre la biblioteca de referencia, con el pasaje
 * que debería aparecer. Se redactan como las haría el equipo, no con las
 * palabras de la norma: así se mide la búsqueda por conceptos.
 *
 * `documento` es la ruta bajo `test/fixtures/biblioteca/textos` sin `.md`, o un
 * prefijo. Sin `documento` vale cualquier documento que contenga el pasaje.
 * `contiene` se compara sin tildes, mayúsculas ni saltos de línea.
 */
export type ConsultaEsperada = {
  consulta: string;
  esperados: { documento?: string; contiene: string }[];
};

const educacion = "anexo-1-requisitos-viabilidad/04-educacion-publica";
const costos = ["anexo-13-estructura-costos-fiducia", "anexo-23-estructura-costos-convenio"];

export const consultasRecuperacion: ConsultaEsperada[] = [
  { consulta: "qué no cuenta como mobiliario institucional", esperados: [{ documento: educacion, contiene: "No constituye mobiliario institucional" }] },
  { consulta: "pupitres y sillas para colegios", esperados: [{ documento: educacion, contiene: "dotación de mobiliario institucional" }] },
  { consulta: "computadores para los estudiantes", esperados: [{ documento: educacion, contiene: "dotación de equipos de cómputo" }] },
  { consulta: "normas sismorresistentes para escuelas", esperados: [{ documento: educacion, contiene: "NSR 2010" }] },
  { consulta: "almacenamiento refrigerado de vacunas", esperados: [{ documento: "anexo-1-requisitos-viabilidad/03-salud-publica", contiene: "centros de acopio PAI" }] },
  { consulta: "permisos ambientales para un acueducto", esperados: [{ documento: "anexo-1-requisitos-viabilidad/01-agua-potable", contiene: "concesión de aguas" }] },
  { consulta: "rellenos sanitarios y manejo de basuras", esperados: [{ documento: "anexo-1-requisitos-viabilidad/01-agua-potable", contiene: "residuos sólidos" }] },
  { consulta: "se puede financiar alumbrado público", esperados: [{ documento: "anexo-1-requisitos-viabilidad/02-energia", contiene: "exclusivos de alumbrado público" }] },
  { consulta: "respaldo eléctrico para los equipos de internet", esperados: [{ documento: "anexo-1-requisitos-viabilidad/07-tecnologias", contiene: "autonomía mínima de 4 horas" }] },
  // El mismo requisito está en varios anexos sectoriales.
  { consulta: "proyectos de frontera y la cancillería", esperados: [{ documento: "anexo-1-requisitos-viabilidad/", contiene: "Ministerio de Relaciones Exteriores sobre la pertinencia" }] },
  { consulta: "bibliotecas y casas de la cultura", esperados: [{ documento: "anexo-1-requisitos-viabilidad/09-infraestructura-cultural", contiene: "Casas de Cultura" }] },
  { consulta: "diseño del pavimento en vías", esperados: [{ documento: "anexo-1-requisitos-viabilidad/08-infraestructura-de-transporte", contiene: "estructura del pavimento" }] },
  { consulta: "porcentaje máximo de imprevistos", esperados: costos.map((documento) => ({ documento, contiene: "máximo del 10% del valor de los costos directos" })) },
  { consulta: "qué gastos de interventoría se reconocen", esperados: [
    ...costos.map((documento) => ({ documento, contiene: "Los gastos asociados a la interventoría" })),
    { documento: "manual-operativo-oxi-r", contiene: "rubro de interventoría de los proyectos, podrá estar incluido" },
  ] },
  { consulta: "suministros separados de la obra", esperados: costos.map((documento) => ({ documento, contiene: "debe ir separado de los costos directos" })) },
  { consulta: "antigüedad del certificado de tradición del lote", esperados: [{ contiene: "tradición y libertad expedido con una antelación no superior a tres (3) meses" }] },
  { consulta: "cuánto del impuesto se puede anticipar a la fiducia", esperados: [{ documento: "decreto-1389-2026", contiene: "no podrá exceder del cincuenta por ciento (50%)" }] },
  { consulta: "seguros contra fuerza mayor en el presupuesto", esperados: [{ documento: "manual-operativo-oxi", contiene: "fuerza mayor o caso fortuito" }] },
  { consulta: "garantías que constituye la gerencia del proyecto", esperados: [{ documento: "manual-operativo-oxi", contiene: "a favor del patrimonio autónomo, las pólizas necesarias" }] },
  { consulta: "municipios donde se pueden ubicar los proyectos", esperados: [{ documento: "manual-operativo-oxi", contiene: "municipios definidos como PDET" }] },
  { consulta: "reembolso de estudios y diseños cuando ejecuta un tercero", esperados: [{ documento: "manual-operativo-oxi", contiene: "paz y salvo por este concepto" }] },
  { consulta: "amenazas naturales durante la vida útil de la obra", esperados: [{ documento: "anexo-8-matriz-riesgos", contiene: "fenómenos naturales y/o climáticos extremos" }] },
];

/** Un caso que acierta con cualquiera de los pasajes, esté en el documento que esté. */
const caso = (consulta: string, ...pasajes: string[]): ConsultaEsperada => ({ consulta, esperados: pasajes.map((contiene) => ({ contiene })) });

/**
 * Lo que Hugo escribió en `buscarEnReferencia` en diciembre de 2026, según las
 * trazas de producción. Usa las palabras de la norma, no las del equipo: esto
 * es lo que la búsqueda atiende de verdad.
 */
export const consultasDeHugo: ConsultaEsperada[] = [
  caso("estudio de mercado minimo tres cotizaciones presupuesto", "tres (3) cotizaciones", "(3) tres cotizaciones"),
  caso("formacion docente apropiacion TIC educacion dotacion", "uso y apropiacion tic", "componente de apropiacion tic"),
  caso("costos de gerencia interventoría fiducia GMF contingencias porcentaje valor del proyecto", "gravamenes a movimientos financieros", "(gmf)", "no podra superar el 10%", "maximo del 10%"),
  caso("respaldo de energia autonomia 4 horas Registro Unico TIC conectividad", "autonomia minima de 4 horas"),
  caso("inventario de dotaciones entregas realizadas en los últimos dos años convenios contratos donaciones no debe beneficiar con los mismos bienes", "realizadas en los ultimos dos anos"),
  caso("costos de formulación y estructuración del proyecto permitidos", "costos de estructuracion, los cuales seran reconocidos", "aprobados costos de estructuracion"),
  caso("conectividad escolar no duplicidad certificación secretaría de educación requisitos infraestructura educativa", "no existe duplicidad con conectividad", "no existe duplicidad en la conectividad"),
  caso("riesgo no mitigable uso del suelo ordenamiento territorial educación", "alto riesgo no mitigable"),
  caso("precios acordes a los de la region certificacion secretaria de planeacion", "precios de la region"),
  caso("comunidades étnicas consulta previa resguardo cabildo certificado", "consulta previa: cuando el proyecto afecte", "procedencia de la consulta previa"),
  caso("certificado de sostenibilidad ingresos de naturaleza permanente entidad territorial beneficiaria", "ingresos de naturaleza permanente"),
  caso("certificado de sostenibilidad", "ingresos de naturaleza permanente"),
  caso("comunidades étnicas plan de vida etnodesarrollo certificado", "plan de etnodesarrollo"),
  caso("certificación representante legal entidad territorial acreditar afectación terremoto activo localización diagnóstico de daños", "relacion causal con el terremoto"),
  caso("ámbito territorial Decreto 1261 de 2026 modificado 1348 de 2026 elegibilidad", "ambito territorial establecido en el articulo 1 del decreto 1261"),
  caso("certificado secretaría de planeación concordancia Plan Nacional de Desarrollo plan de desarrollo territorial programa", "en concordancia con el plan nacional de desarrollo y"),
  caso("disponibilidad de servicios públicos plan de contingencia edificaciones en uso existencia y funcionamiento de la sede educativa", "plan de contingencia para garantizar el funcionamiento"),
  caso("SENA", "infraestructura educativa sena", "formacion del sena"),
  caso("infraestructura de educacion superior", "infraestructura educativa de educacion superior"),
  caso("certificado de afectación sedes educativas requisitos educación pública OXI-R", "relacion causal con el terremoto"),
  caso("duplicidad dotación mobiliario otras fuentes de financiación", "realizadas en los ultimos dos anos", "financiados con otras fuentes", "financiadas con otras fuentes"),
  caso("registro de afectacion UNGRD certificacion afectacion terremoto", "registro de afectacion de la unidad nacional", "relacion causal con el terremoto"),
  caso("dotación mobiliario escolar requisitos inventario dotaciones sedes a beneficiar", "realizadas en los ultimos dos anos"),
];

/** Lo mismo que preguntaría una persona sin conocer la norma, casi sin palabras en común con el pasaje. */
export const consultasDePersona: ConsultaEsperada[] = [
  caso("qué pasa si otra entidad ya le dio portátiles al colegio", "realizadas en los ultimos dos anos"),
  caso("quién paga el mantenimiento después de entregar la obra", "ingresos de naturaleza permanente"),
  caso("el lote queda en zona de deslizamiento", "alto riesgo no mitigable"),
  caso("cuántas cotizaciones hay que pedir", "tres (3) cotizaciones", "(3) tres cotizaciones"),
  caso("cómo demostrar que el terremoto dañó la escuela", "relacion causal con el terremoto"),
  caso("qué hacemos con los alumnos mientras dura la obra", "plan de contingencia para garantizar el funcionamiento"),
  caso("el proyecto afecta a una comunidad indígena", "consulta previa: cuando el proyecto afecte", "procedencia de la consulta previa", "plan de etnodesarrollo"),
  caso("impuesto del 4 por mil en el presupuesto", "gravamenes a movimientos financieros", "(gmf)"),
  caso("enseñar a los profesores a usar los equipos", "uso y apropiacion tic", "componente de apropiacion tic"),
  caso("la sede ya tiene internet de otro programa", "no existe duplicidad con conectividad", "no existe duplicidad en la conectividad"),
  caso("qué pasa si se va la luz en el colegio y se cae el internet", "autonomia minima de 4 horas"),
  caso("tope del dinero para imprevistos", "no podra superar el 10%", "maximo del 10%"),
  caso("cuándo me devuelven lo que gasté en los diseños", "costos de estructuracion, los cuales seran reconocidos", "aprobados costos de estructuracion", "paz y salvo por este concepto"),
  caso("quién certifica que lo que cobran es normal en la zona", "precios de la region"),
  caso("el proyecto tiene que cuadrar con el plan del alcalde", "en concordancia con el plan nacional de desarrollo y"),
  caso("construir un centro de formación técnica", "infraestructura educativa sena", "formacion del sena"),
];
