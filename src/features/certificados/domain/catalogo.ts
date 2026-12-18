import type { Modalidad } from "@/db/schema";

/** Quién firma un certificado: el representante legal de la entidad territorial o su secretaría de planeación. */
export type Firmante = "representante" | "planeacion";

export type TipoCertificado = {
  id: string;
  nombre: string;
  firma: Firmante;
  /** Lo que pide la norma, con el numeral de la lista de verificación de donde sale. */
  requisito: string;
  /** Cómo se redacta: qué numerales lleva y de dónde salen los datos. */
  guia: string;
  /** Si lleva un anexo en Excel con la relación de los activos o beneficiarios. */
  anexo: boolean;
};

/**
 * Los certificados de la entidad territorial que pide la ART en
 * Reconstrucción (Decreto Legislativo 1389 de 2026). Salen del numeral 3 y del
 * numeral 12 de la lista de verificación de factibilidad OXI-R (Anexo 6 del
 * Manual Operativo) y del modelo de carta de solicitud que el equipo envía a
 * la gobernación o la alcaldía.
 */
export const CERTIFICADOS_OXI_R = [
  {
    id: "afectacion",
    nombre: "Certificado de afectación",
    firma: "representante",
    requisito:
      "Numeral 3 del Anexo 6: la infraestructura, el bien o servicio y los beneficiarios del proyecto deben estar en el registro de afectación de la UNGRD. Si la afectación no está específicamente en los datos de la UNGRD, se acredita con una certificación del representante legal de la entidad territorial en la que conste que el proyecto se deriva de la emergencia del 10 de agosto de 2026, especificando el activo afectado, la localización, el diagnóstico de daños, la relación causal con el terremoto y el registro fotográfico o técnico. Numeral 2: el proyecto debe estar en los municipios del artículo 1 del Decreto 1261 de 2026 modificado por el Decreto 1348 de 2026.",
    guia: `Numerales, en este orden:
1. Ámbito territorial: los municipios del proyecto están dentro del ámbito del artículo 1 del Decreto 1261 de 2026, modificado por el Decreto 1348 de 2026 (municipios del Reporte Situacional No. 36 de la Sala de Crisis de la UNGRD). Tabla por municipio con su código DANE, cuántos activos o sedes del proyecto tiene y la población o matrícula si el expediente la trae. Si no puedes confirmar que un municipio está en el listado, déjalo entre corchetes.
2. Declaratoria de calamidad pública: el decreto de la entidad territorial que la declaró, con número y fecha si el expediente los trae.
3. Identificación y localización de los activos afectados: qué activos son (sedes, equipos, redes) y dónde están. Remite al anexo con la relación completa.
4. Diagnóstico de los daños: tabla por municipio con lo que dicen los soportes del expediente (formularios de evaluación de daños, conceptos técnicos, seguimientos). Cuenta con calcularTablasExpediente: activos con soporte, por validar, sin soporte individual, y los niveles de habitabilidad o de daño que traigan. Luego un párrafo con los totales y porcentajes. Agrega un párrafo entre corchetes para que la entidad describa la afectación de los bienes y servicios que financia el proyecto si el expediente no la documenta.
5. Activos sin soporte individual en los registros de la UNGRD: la entidad certifica su afectación con sus propios registros. Va entre corchetes lo que la entidad debe confirmar (fuente, fechas de verificación) y la advertencia de excluir los que no se puedan acreditar.
6. Relación causal con el terremoto del 10 de agosto de 2026: por qué las afectaciones vienen del sismo y cómo el proyecto restablece la prestación del servicio. No afirmes daños que los soportes no muestran.
7. Soportes: lista de lo que se adjunta (anexo, decreto, formularios con sus códigos, registro fotográfico entre corchetes si no está).
El anexo en Excel es la relación completa de activos o sedes con su localización, estado del soporte, habitabilidad, daño y documento de soporte, más una columna vacía para que la entidad valide los que no tienen soporte.
En la nota para la entidad di cuántos activos faltan por validar, las inconsistencias que viste en los soportes (por ejemplo una entidad evaluadora que no corresponde al territorio) y qué hay que confirmar antes de firmar.`,
    anexo: true,
  },
  {
    id: "planeacion",
    nombre: "Certificado de planeación: riesgo no mitigable, uso del suelo y planes de desarrollo",
    firma: "planeacion",
    requisito:
      "Numeral 12, literal A, del Anexo 6: el proyecto no está localizado en zona que presente alto riesgo no mitigable y está acorde con el uso y tratamientos del suelo del respectivo instrumento de ordenamiento territorial. Además, la concordancia del proyecto con el Plan Nacional de Desarrollo y el plan de desarrollo de la entidad territorial.",
    guia: `Numerales, en este orden:
1. Riesgo no mitigable: los predios o sedes donde se ejecuta el proyecto no están en zonas de alto riesgo no mitigable según los estudios de amenaza y riesgo de los instrumentos de ordenamiento territorial vigentes.
2. Uso del suelo: el proyecto es acorde con los usos y tratamientos del suelo. Si es dotación sin obra, dilo: los predios son equipamientos existentes y la dotación no cambia su uso. Tabla por municipio con el instrumento (POT, PBOT o EOT) y su acuerdo de adopción, entre corchetes si no hay fuente.
3. Concordancia con los planes de desarrollo: el Plan Nacional de Desarrollo vigente y el plan de desarrollo de la entidad territorial, con una tabla de línea estratégica, componente o sector, programa y meta de producto. Usa la alineación de la idea o del expediente. Puedes buscar en internet el nombre y el acto de adopción del plan de desarrollo, con fuente oficial. Lo que no encuentres, entre corchetes.
En la nota para la entidad avisa si algún activo del proyecto tiene concepto de no habitable o daño severo en los soportes: riesgo no mitigable no es lo mismo que daño de la edificación, pero la ART puede preguntarlo.`,
    anexo: false,
  },
  {
    id: "precios",
    nombre: "Certificado de precios",
    firma: "planeacion",
    requisito:
      "Numeral 12, literal C, del Anexo 6: los precios del proyecto están acordes a los de la región. El numeral 9 pide el presupuesto detallado con el análisis de precios unitarios, el estudio de mercado o las cotizaciones.",
    guia: `Un numeral que certifica que los precios unitarios del presupuesto corresponden a los valores de mercado de la región y son los usados para el tipo de bienes y servicios del proyecto, con una tabla por componente: componente, referencia de precio (acuerdo marco de Colombia Compra Eficiente, cotizaciones, precios unitarios de la gobernación) y valor. Si hay presupuesto armado, toma de ahí los componentes, las referencias y los valores. Si no, búscalos en el expediente (presupuestos, simuladores de acuerdo marco, cotizaciones) y deja entre corchetes lo que no tenga fuente. Incluye los costos de Obras por Impuestos de la Tabla 3 del Manual Operativo como una fila. El valor total del proyecto va en la ficha.
En la nota para la entidad avisa si el expediente trae valores distintos del proyecto sin conciliar.`,
    anexo: false,
  },
  {
    id: "unico",
    nombre: "Certificado único",
    firma: "representante",
    requisito:
      "Numeral 12 del Anexo 6, literal B: declaración del representante de la entidad territorial de que no existe otra entidad o empresa, nacional o internacional, financiando el mismo proyecto o su mismo alcance físico, con el compromiso de informar a la ART de inmediato cualquier cambio. Literal E: sostenibilidad, suscrita por el representante legal de la entidad que operará los bienes, que se compromete a asumir los gastos de operación y funcionamiento con ingresos de naturaleza permanente. En educación lo firma el representante legal de la entidad territorial certificada. En la opción Convenio, compromiso de suscribir el convenio con la entidad nacional competente y el contribuyente.",
    guia: `Es una carta dirigida a la Agencia de Renovación del Territorio (Dirección de Programación y Gestión para la Implementación), con referencia al proyecto, la modalidad, la opción y la fase. El verbo "CERTIFICO" va después de la ficha. Numerales:
1. Financiación exclusiva por Obras por Impuestos: es la única fuente, sin recursos de la entidad, contrapartida del Estado ni cooperación internacional tramitada por ella.
2. No concurrencia de otras fuentes: nadie más financia el mismo proyecto o su alcance físico, con el compromiso de informar a la ART.
3. Destinación exclusiva al uso público de los bienes que se entregan, para el servicio público al que sirven, sin enajenarlos ni darles otro uso.
4. Sostenibilidad: la entidad asume la operación, el mantenimiento y los gastos de funcionamiento con ingresos permanentes. Viñetas con lo que cubre según el proyecto (servicios recurrentes al terminar el periodo financiado, mantenimiento después de la garantía, aseguramiento y custodia, personal). La fuente de los recursos entre corchetes si el expediente no la trae.
5. Solo si la opción es Convenio: el compromiso de suscribir el convenio de obras por impuestos con la entidad nacional competente y el contribuyente.`,
    anexo: false,
  },
] as const satisfies readonly TipoCertificado[];

export type IdCertificado = (typeof CERTIFICADOS_OXI_R)[number]["id"];

const POR_ID = new Map<string, TipoCertificado>(CERTIFICADOS_OXI_R.map((c) => [c.id, c]));

export const tipoCertificado = (id: string): TipoCertificado | undefined => POR_ID.get(id);

/** Los certificados que Hugo redacta para un proyecto, o por qué no hay. */
export function certificadosDelProyecto({ modalidad }: { modalidad: Modalidad | null }):
  | { tipos: readonly TipoCertificado[]; motivo: null }
  | { tipos: readonly []; motivo: string } {
  if (modalidad === "oxi_reconstruccion") return { tipos: CERTIFICADOS_OXI_R, motivo: null };
  if (!modalidad) return { tipos: [], motivo: "Elige la modalidad del proyecto en la ficha para saber qué certificados pide la ART." };
  return {
    tipos: [],
    motivo: "Por ahora Hugo redacta los certificados de Obras por Impuestos para la Reconstrucción. En la modalidad ordinaria los llena con los modelos de la ART en Ideación, en Formatos del expediente.",
  };
}

/** Si el proyecto es de la gobernación o de varios municipios: firma la gobernación. Si es de un municipio, la alcaldía. */
export function esDepartamental({ entidad, municipios }: { entidad: string | null; municipios: readonly string[] }) {
  if (entidad) return /gobernaci[oó]n|departamento/i.test(entidad);
  return municipios.length !== 1;
}

/** Quién firma, dicho para Hugo, según la entidad territorial del proyecto. */
export function quienFirma(tipo: TipoCertificado, proyecto: { entidad: string | null; departamento: string | null; municipios: readonly string[] }) {
  const departamental = esDepartamental(proyecto);
  const territorio = departamental
    ? `del departamento de ${proyecto.departamento ?? "[departamento]"}`
    : `del municipio de ${proyecto.municipios[0] ?? "[municipio]"}`;
  if (tipo.firma === "representante") return `El ${departamental ? "gobernador" : "alcalde"}, representante legal ${territorio}.`;
  return `La secretaría de planeación ${territorio}.`;
}
