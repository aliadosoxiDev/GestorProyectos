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
