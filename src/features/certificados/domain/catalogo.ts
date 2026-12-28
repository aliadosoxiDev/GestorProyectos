import type { Modalidad } from "@/db/schema";

/**
 * Quién firma un documento del paquete: el representante legal de la entidad
 * territorial, su secretaría de planeación, la secretaría del sector, el
 * alcalde de un municipio, planeación municipal con la autoridad étnica, o
 * quien estructura el proyecto (una solicitud de cotización).
 */
export type Firmante = "representante" | "planeacion" | "sectorial" | "alcalde" | "planeacionEtnica" | "estructurador";

/**
 * De cuántos hay: uno por proyecto, uno por la secretaría del sector, uno por
 * municipio o uno por grupo de ítems. El ámbito (`certificados.ambito`) dice
 * cuál: la secretaría, el municipio o el grupo.
 */
export type Alcance = "proyecto" | "secretaria" | "municipio" | "grupo";

export type TipoCertificado = {
  id: string;
  nombre: string;
  firma: Firmante;
  alcance: Alcance;
  /** Si Hugo decide con el expediente si va y para qué ámbitos. Los demás van siempre. */
  propuesto: boolean;
  /** Cuándo aplica y cómo se nombra el ámbito, para que Hugo lo proponga. */
  cuando?: string;
  /** Cómo se llama el grupo en la página cuando hay varios. */
  plural?: string;
  /** Lo que pide la norma, con el numeral de la lista de verificación de donde sale. */
  requisito: string;
  /** Cómo se redacta: qué numerales lleva y de dónde salen los datos. */
  guia: string;
  /** Los numerales que siempre lleva, en orden. Un documento con menos está incompleto. */
  numerales?: readonly string[];
};

/**
 * Los documentos que la entidad territorial firma para radicar ante la ART en
 * Reconstrucción (Decreto Legislativo 1389 de 2026), más la solicitud de
 * cotización que soporta el estudio de mercado. Salen de los numerales 3, 9 y
 * 12 de la lista de verificación de factibilidad OXI-R (Anexo 6 del Manual
 * Operativo), de la relación de documentos que el equipo envía a la
 * gobernación o la alcaldía y de los modelos de la ART.
 */
export const CERTIFICADOS_OXI_R = [
  {
    id: "afectacion",
    numerales: ["Ámbito territorial", "Declaratoria de calamidad pública", "Identificación y localización de los activos afectados", "Diagnóstico de los daños", "Activos sin soporte individual en los registros de la UNGRD", "Relación causal con el terremoto", "Soportes"],
    nombre: "Certificado de afectación",
    firma: "representante",
    alcance: "proyecto",
    propuesto: false,
    requisito:
      "Numeral 3 del Anexo 6: la infraestructura, el bien o servicio y los beneficiarios del proyecto deben estar en el registro de afectación de la UNGRD. Si la afectación no está específicamente en los datos de la UNGRD, se acredita con una certificación del representante legal de la entidad territorial en la que conste que el proyecto se deriva de la emergencia del 10 de agosto de 2026, especificando el activo afectado, la localización, el diagnóstico de daños, la relación causal con el terremoto y el registro fotográfico o técnico. Numeral 2: el proyecto debe estar en los municipios del artículo 1 del Decreto 1261 de 2026 modificado por el Decreto 1348 de 2026.",
    guia: `Numerales, en este orden:
1. Ámbito territorial: los municipios del proyecto están dentro del ámbito del artículo 1 del Decreto 1261 de 2026, modificado por el Decreto 1348 de 2026 (municipios del Reporte Situacional No. 36 de la Sala de Crisis de la UNGRD). Tabla por municipio con su código DANE, cuántos activos o sedes del proyecto tiene y la población o matrícula si el expediente la trae. Si no puedes confirmar que un municipio está en el listado, déjalo entre corchetes.
2. Declaratoria de calamidad pública: el decreto de la entidad territorial que la declaró, con número y fecha si el expediente los trae. La fecha suele estar al final del acto, junto a la firma.
3. Identificación y localización de los activos afectados: qué activos son (sedes, equipos, redes) y dónde están. Remite al anexo del proyecto con la relación completa.
4. Diagnóstico de los daños: tabla por municipio armada con armarTabla sobre el anexo: activos, con soporte, por validar, sin soporte individual, y los niveles de habitabilidad o de daño que traiga (contarSi por cada valor). Luego un párrafo con los totales y porcentajes. Agrega un párrafo entre corchetes para que la entidad describa la afectación de los bienes y servicios que financia el proyecto si el expediente no la documenta.
5. Activos sin soporte individual en los registros de la UNGRD: la entidad certifica su afectación con sus propios registros. Va entre corchetes lo que la entidad debe confirmar (fuente, fechas de verificación) y la advertencia de excluir los que no se puedan acreditar.
6. Relación causal con el terremoto del 10 de agosto de 2026: por qué las afectaciones vienen del sismo y cómo el proyecto restablece la prestación del servicio. No afirmes daños que los soportes no muestran.
7. Soportes: lista de lo que se adjunta (anexo, decreto, formularios con sus códigos, registro fotográfico entre corchetes si no está).
En la nota para la entidad di cuántos activos faltan por validar, las inconsistencias que viste en los soportes (por ejemplo una entidad evaluadora que no corresponde al territorio) y qué hay que confirmar antes de firmar.`,
  },
  {
    id: "planeacion",
    numerales: ["Riesgo no mitigable", "Uso del suelo", "Concordancia con los planes de desarrollo"],
    nombre: "Certificado de planeación: riesgo no mitigable, uso del suelo y planes de desarrollo",
    firma: "planeacion",
    alcance: "proyecto",
    propuesto: false,
    requisito:
      "Numeral 12, literal A, del Anexo 6: el proyecto no está localizado en zona que presente alto riesgo no mitigable y está acorde con el uso y tratamientos del suelo del respectivo instrumento de ordenamiento territorial. Además, la concordancia del proyecto con el Plan Nacional de Desarrollo y el plan de desarrollo de la entidad territorial.",
    guia: `Numerales, en este orden:
1. Riesgo no mitigable: los predios o sedes donde se ejecuta el proyecto no están en zonas de alto riesgo no mitigable según los estudios de amenaza y riesgo de los instrumentos de ordenamiento territorial vigentes. Si el expediente no trae esos estudios, agrega al final de la frase [confirmar con los estudios de cada municipio antes de firmar] y no digas que se hizo una verificación o una constatación.
2. Uso del suelo: el proyecto es acorde con los usos y tratamientos del suelo. Si es dotación sin obra, dilo: los predios son equipamientos existentes y la dotación no cambia su uso. Tabla por municipio con el instrumento (POT, PBOT o EOT) y su acuerdo de adopción, entre corchetes si no hay fuente.
3. Concordancia con los planes de desarrollo: el Plan Nacional de Desarrollo vigente y el plan de desarrollo de la entidad territorial, con una tabla de línea estratégica, componente o sector, programa y meta de producto. Usa la alineación de la idea o del expediente. Puedes buscar en internet el nombre y el acto de adopción del plan de desarrollo, con fuente oficial. Lo que no encuentres, entre corchetes.
En la nota para la entidad avisa si algún activo del proyecto tiene concepto de no habitable o daño severo en los soportes: riesgo no mitigable no es lo mismo que daño de la edificación, pero la ART puede preguntarlo.`,
  },
  {
    id: "precios",
    numerales: ["Precios de mercado de la región"],
    nombre: "Certificado de precios",
    firma: "planeacion",
    alcance: "proyecto",
    propuesto: false,
    requisito:
      "Numeral 12, literal C, del Anexo 6: los precios del proyecto están acordes a los de la región. El numeral 9 pide el presupuesto detallado con el análisis de precios unitarios, el estudio de mercado o las cotizaciones.",
    guia: `Un numeral que certifica que los precios unitarios del presupuesto corresponden a los valores de mercado de la región y son los usados para el tipo de bienes y servicios del proyecto, con una tabla por componente: componente, referencia de precio (acuerdo marco de Colombia Compra Eficiente, cotizaciones, precios unitarios de la gobernación) y valor. Si hay presupuesto armado, toma de ahí los componentes, las referencias y los valores. Si no, busca los componentes y las referencias en el expediente (presupuestos, simuladores de acuerdo marco, cotizaciones) y deja los valores por llenar. Incluye los costos de Obras por Impuestos de la Tabla 3 del Manual Operativo como una fila. El valor total del proyecto va en la ficha.
En la nota para la entidad avisa si el expediente trae valores distintos del proyecto sin conciliar.`,
  },
  {
    id: "unico",
    numerales: ["Financiación exclusiva por Obras por Impuestos", "No concurrencia de otras fuentes", "Destinación exclusiva al uso público", "Sostenibilidad"],
    nombre: "Certificado único",
    firma: "representante",
    alcance: "proyecto",
    propuesto: false,
    requisito:
      "Numeral 12 del Anexo 6, literal B: declaración del representante de la entidad territorial de que no existe otra entidad o empresa, nacional o internacional, financiando el mismo proyecto o su mismo alcance físico, con el compromiso de informar a la ART de inmediato cualquier cambio. Literal E: sostenibilidad, suscrita por el representante legal de la entidad que operará los bienes, que se compromete a asumir los gastos de operación y funcionamiento con ingresos de naturaleza permanente. En educación lo firma el representante legal de la entidad territorial certificada. En la opción Convenio, compromiso de suscribir el convenio con la entidad nacional competente y el contribuyente.",
    guia: `Es una carta dirigida a la Agencia de Renovación del Territorio (Dirección de Programación y Gestión para la Implementación), con referencia al proyecto, la modalidad, la opción y la fase. El verbo "CERTIFICO" va después de la ficha. Numerales:
1. Financiación exclusiva por Obras por Impuestos: es la única fuente, sin recursos de la entidad, contrapartida del Estado ni cooperación internacional tramitada por ella.
2. No concurrencia de otras fuentes: nadie más financia el mismo proyecto o su alcance físico, con el compromiso de informar a la ART.
3. Destinación exclusiva al uso público de los bienes que se entregan, para el servicio público al que sirven, sin enajenarlos ni darles otro uso.
4. Sostenibilidad: la entidad asume la operación, el mantenimiento y los gastos de funcionamiento con ingresos permanentes. Viñetas con lo que cubre según el proyecto (servicios recurrentes al terminar el periodo financiado, mantenimiento después de la garantía, aseguramiento y custodia, personal). La fuente de los recursos entre corchetes si el expediente no la trae.
5. Solo si la opción es Convenio: el compromiso de suscribir el convenio de obras por impuestos con la entidad nacional competente y el contribuyente.`,
  },
  {
    id: "sectorial",
    numerales: ["Existencia y funcionamiento", "Planta de personal", "Financiación solo con Obras por Impuestos", "No duplicidad", "Información oficial"],
    plural: "Certificado de la secretaría del sector",
    nombre: "Certificado de la secretaría del sector",
    firma: "sectorial",
    alcance: "secretaria",
    propuesto: true,
    cuando:
      "Va cuando los bienes o servicios se entregan a establecimientos o sedes que administra una secretaría del sector de la entidad territorial (educación, salud, agua). El ámbito es el nombre de la secretaría como firma, p. ej. Secretaría de Educación Departamental de Risaralda. La de Planeación no es una secretaría del sector: sus certificados van siempre.",
    requisito:
      "Relación de documentos de la entidad territorial: la secretaría del sector certifica la existencia y el funcionamiento de los establecimientos o sedes beneficiarias con su código y su localización, que cuentan con los servicios públicos para recibir los bienes, la planta de personal, la no duplicidad del servicio con otros programas y que la información del diagnóstico es oficial. En educación lo firma la secretaría de la entidad territorial certificada.",
    guia: `Encabezado: quién certifica en dos líneas (LA SECRETARÍA DE ... y PARA EL PROYECTO DE OBRAS POR IMPUESTOS PARA LA RECONSTRUCCIÓN), la ficha del proyecto con la matrícula o población beneficiaria y su corte, y el verbo CERTIFICA QUE después de la ficha. Numerales en cifras ("1. Existencia y funcionamiento de los establecimientos.").
1. Existencia y funcionamiento: los establecimientos son oficiales, están a cargo de la secretaría y funcionan, y sus sedes beneficiarias, identificadas con su código DANE, su zona y sus coordenadas en el anexo, están creadas y cuentan con los servicios públicos y la infraestructura para albergar los bienes, en particular la energía eléctrica. Si hay sedes con concepto de habitabilidad restringido, la salvedad va entre corchetes. Si el expediente no acredita los servicios públicos, agrega al final de la frase [confirmar los servicios de cada sede antes de firmar]. Tabla con armarTabla agrupada por municipio y establecimiento: código DANE del establecimiento, sedes del proyecto, urbanas y rurales (contarSi sobre la zona) y matrícula (sumar), con total.
2. Planta de personal: tabla por establecimiento con las columnas de la planta (docentes de aula activos, directivos docentes) vacías para que la secretaría las llene, armada con armarTabla y columnas vacia.
3. Financiación solo con Obras por Impuestos: las actividades se financian en su totalidad con el mecanismo y la secretaría verificó que no hay otros recursos.
4. No duplicidad: ninguna sede recibe el mismo servicio o bien por otro programa nacional o departamental. La fuente y el corte de esa verificación entre corchetes si el expediente no los trae.
5. Información oficial: de dónde sale el diagnóstico (SIMAT con su corte, planta de personal, reportes de los rectores, registros de la secretaría), por lo que es fidedigna y verificable.
Al final, que el anexo hace parte integral del certificado y "Para constancia se firma en ... a los [día] días del mes de [mes] de [año]." Firma: [NOMBRE COMPLETO], Secretario(a) de ..., la entidad territorial.
En la nota para la entidad: lo que hay que diligenciar (la planta), las cifras que no cuadran entre el anexo y el documento técnico, las sedes con concepto no habitable o de uso restringido con su número, y verificar la conectividad o el servicio a la fecha de firma.`,
  },
  {
    id: "alcalde",
    numerales: ["Financiación exclusivamente por Obras por Impuestos", "Servicios públicos", "Sostenibilidad"],
    plural: "Certificados de los alcaldes",
    nombre: "Certificado del alcalde",
    firma: "alcalde",
    alcance: "municipio",
    propuesto: true,
    cuando:
      "Va uno por cada municipio donde el proyecto entrega bienes o servicios cuando la entidad territorial es el departamento: el alcalde certifica lo que pasa en su municipio. El ámbito es el nombre del municipio como está en la ficha.",
    requisito:
      "Modelo de certificación del alcalde de la ART, adaptado a Obras por Impuestos para la Reconstrucción (el modelo original cita el artículo 238 de la Ley 1819 de 2016 y los municipios ZOMAC, que no son el marco de este mecanismo): financiación exclusiva por Obras por Impuestos, los servicios públicos de las sedes o predios del municipio y la sostenibilidad de lo que se entrega.",
    guia: `Es una carta dirigida a la Agencia de Renovación del Territorio (ART), Dirección de Programación y Gestión para la Implementación, Bogotá D.C., con referencia "Presentación de proyecto en fase de ..., opción .... Obras por Impuestos para la Reconstrucción (OXI-R). ID MGA ...". Lugar: el municipio. Introducción: "En calidad de Alcalde(sa) del Municipio de ..., respecto del siguiente proyecto, a ejecutarse en municipios del ámbito territorial del artículo 1 del Decreto 1261 de 2026, modificado por el Decreto 1348 de 2026, y para efectos de continuar el trámite del Decreto Legislativo 1389 de 2026 y del Manual Operativo, que se encuentra identificado así:". La ficha lleva la localización y la población en el municipio, contadas con armarTabla filtrando por {ambito}. El verbo CERTIFICO va después de la ficha. Numerales en cifras:
1. Financiación exclusivamente por Obras por Impuestos: el proyecto no tiene fuentes de la entidad, ni contrapartida del Estado ni cooperación internacional tramitada por ella.
2. Servicios públicos: las sedes o predios del municipio, relacionados en la tabla, cuentan con agua y electricidad. Si el expediente no lo acredita sede por sede, agrega al final de la frase [confirmar los servicios de cada sede antes de firmar]. Tabla con armarTabla sobre el anexo, filtrada por el municipio {ambito}, una fila por sede: número, establecimiento, sede, Código DANE sede y zona. Usa exactamente ese título para el código y conserva sus 12 cifras.
3. Sostenibilidad: en coordinación con la secretaría del sector de la entidad territorial, el municipio garantiza la sostenibilidad de lo que se entrega en su territorio.
Cierre: que se expide como soporte del trámite ante la ART y "Cordialmente,". Firma: [NOMBRE COMPLETO], Alcalde(sa) Municipal, Municipio de ....
En la nota para la entidad: por qué lo firma el alcalde aunque la entidad sea el departamento, confirmar agua y energía en todas las sedes, y las sedes del municipio con concepto no habitable o de uso restringido, por nombre, contadas con armarTabla.`,
  },
  {
    id: "etnico",
    plural: "Certificados de plan de vida o etnodesarrollo",
    nombre: "Certificado de plan de vida o etnodesarrollo",
    firma: "planeacionEtnica",
    alcance: "municipio",
    propuesto: true,
    cuando:
      "Va uno por cada municipio donde el proyecto beneficia a comunidades étnicas (resguardos, cabildos, consejos comunitarios) o sedes con matrícula étnica importante. Proponlo solo si el expediente muestra población indígena o afrodescendiente en el municipio, con la cifra en el motivo. El ámbito es el nombre del municipio.",
    requisito:
      "Numeral 12 del Anexo 6: cuando el proyecto se ejecuta en territorio de comunidades étnicas, la concordancia del proyecto con su plan de vida o plan de etnodesarrollo, y de este con el Plan Nacional de Desarrollo y los planes de desarrollo de las entidades territoriales. Lo firman la secretaría de planeación del municipio y la autoridad étnica.",
    guia: `Sin ficha ni carta. Encabezado en tres líneas: LA SECRETARÍA DE PLANEACIÓN MUNICIPAL DE ..., Y LA AUTORIDAD ÉTNICA [nombre del resguardo, cabildo o comunidad], y el verbo HACEN CONSTAR QUE. Numerales sin título, solo párrafos:
1. El plan de vida o plan de etnodesarrollo de la comunidad [nombre de la comunidad] está en concordancia con el Plan Nacional de Desarrollo y con los planes de desarrollo de las entidades territoriales.
2. El proyecto (nombre MGA en negrita con **asteriscos**, con su código ID MGA) está en concordancia con ese plan, que a su vez concuerda con el Plan Nacional de Desarrollo vigente (nombre y ley), el plan de desarrollo departamental (nombre y ordenanza) y el municipal (nombre y acuerdo, entre corchetes si no hay fuente), en línea con el programa de la tabla: línea estratégica, componente y programa, entre corchetes si el expediente no lo trae.
3. La población étnica que beneficia el proyecto en el municipio: tabla con armarTabla filtrada por {ambito}, por establecimiento: sedes, matrícula, estudiantes indígenas y afrodescendientes (o la población que corresponda), con total. Si el anexo no trae la población étnica, búscala en el resto del expediente. Si está en otro libro de Excel, arma la tabla con ese origen. Si está en un Word o un PDF (p. ej. la encuesta diagnóstica del municipio, que la trae por establecimiento), léelo y escribe tú la tabla en el campo tabla, con las sedes y la matrícula del anexo y la población étnica de ese documento. No dejes vacía una columna que el expediente sí trae.
4. Que el proyecto también está alineado con el Plan Nacional de Desarrollo.
Cierre: "Para constancia se firma en ..., a los [día] días del mes de [mes] de [año]." Dos firmas: el secretario(a) de planeación municipal y la autoridad étnica ([Cargo y resguardo, cabildo o comunidad]).
En la nota para la entidad: por qué aplica (pueblo, resguardos, porcentaje de la matrícula étnica por establecimiento), que firman las dos partes, que se deje solo el plan que corresponda (de vida o de etnodesarrollo) y de dónde salen las cifras.`,
  },
  {
    id: "cotizacion",
    plural: "Solicitudes de cotización",
    nombre: "Solicitud de cotización",
    firma: "estructurador",
    alcance: "grupo",
    propuesto: true,
    cuando:
      "Va una por cada grupo de ítems del presupuesto que se contrata con un mismo tipo de proveedor y requiere estudio de mercado: bienes con ficha técnica (p. ej. equipos de cómputo y licencias, muebles de carga, conectividad) y servicios que presta una firma (p. ej. gerencia del proyecto, interventoría, formación con una institución de educación superior). No va para el personal que contrata directamente el estructurador ni para costos sin proveedor (fiducia, impuestos, imprevistos). El equipo también la llama términos de referencia de la cotización. El ámbito es el grupo en pocas palabras, p. ej. Equipos de cómputo y licencias, o Interventoría del proyecto.",
    requisito:
      "Numeral 9 del Anexo 6: presupuesto detallado con el análisis de precios unitarios, el estudio de mercado o las cotizaciones. La solicitud de cotización es el soporte del estudio de mercado: se envía a mínimo tres proveedores por ítem y se promedian sus precios. El equipo la llama también términos de referencia, pero no son los de la contratación.",
    guia: `No es un certificado: es una carta a un proveedor que firma quien estructura el proyecto (la unión temporal o el contribuyente), así que la firma va antes de las especificaciones y no lleva verbo ni ficha. Título arriba: SOLICITUD DE COTIZACIÓN. Lugar y fecha. Destinatario: Señores, [EMPRESA], Ciudad. Referencia con etiqueta ASUNTO: propuesta económica de los ítems del grupo.
Introducción: el proyecto por su nombre MGA (en negrita con **asteriscos**) y su ID, qué se requiere con cantidades (en negrita) y dónde se entrega (sedes, municipios, zona rural o de difícil acceso), que pueden cotizar todos los ítems o solo los de su portafolio, que la solicitud es para el estudio de mercado y no es una oferta ni compromiso de contratación, y el correo de contacto entre corchetes. Cierre: "Cordial saludo,". Firma: [NOMBRE COMPLETO], [Cargo], la unión temporal o el contribuyente.
Si el grupo es de servicios (gerencia, interventoría, formación), la introducción pide la propuesta económica por el periodo de ejecución, con la duración en letras y números, y después de la firma van, en este orden: sección DESCRIPCIÓN DEL PROYECTO (qué busca, los componentes en viñetas con sus cifras, el horizonte de ejecución y el presupuesto referencial), sección LUGAR DE EJECUCIÓN Y COBERTURA (municipios, zona, beneficiarios y una tabla por municipio armada con armarTabla sobre el anexo), sección ALCANCE DEL SERVICIO (las obligaciones según la norma: para interventoría el seguimiento técnico, administrativo, financiero, contable y jurídico, para gerencia la coordinación de la ejecución), sección PERSONAL REQUERIDO (tabla de rol, perfil, experiencia mínima, cantidad y dedicación, entre corchetes lo que el expediente no traiga), el cuadro de cotización (rol, cantidad, dedicación, meses, valor mensual, valor total, con los valores entre corchetes vacíos, más una fila de costos indirectos) y CONDICIONES GENERALES como en los bienes. No uses la estructura de bienes de abajo.
Si el grupo es de bienes, después de la firma (despuesDeFirma), en este orden:
1. Sección ELEMENTOS REQUERIDOS Y ESPECIFICACIONES TÉCNICAS. Por cada ítem un numeral "1. Nombre del ítem:" con cantidad y para cuántas sedes, y tablas de Característica y Especificación mínima sacadas de la ficha técnica del documento técnico o del informe de validación (técnicas, software y licenciamiento, garantía), cada tabla en su numeral con un título corto. Si la ficha de un ítem no está en el expediente, propón especificaciones razonables con las cifras entre corchetes y dilo en la nota.
Usa la ficha técnica más reciente del ministerio que esté en el expediente, di en la nota cuál es y su fecha, y no copies requisitos de una versión anterior ni agregues accesorios que la vigente no pide (p. ej. la guaya de seguridad): suben el precio y devuelven el estudio de mercado. Describe por características, sin marca ni modelo: la marca la pone el proveedor en su oferta.
Si el grupo trae equipos de cómputo, pide que el precio incluya, cada uno en su línea y según la ficha vigente: la licencia ofimática a perpetuidad, el marcado láser de la carcasa con los textos y logos que pida la ficha (ministerio, Obras por Impuestos, contribuyente), la carga de los contenidos digitales del ministerio y de la secretaría de educación, y la garantía con reposición del equipo sin costo. Si la ficha no trae alguno, déjalo entre corchetes para confirmar y anótalo en la nota.
Si el grupo es de conectividad, da la capacidad por sede y cuántas sedes van con cada una, el reúso, los meses de servicio y las condiciones de la ficha o de la entidad, con su fuente. La tecnología (fibra, radio, satelital) no la fijas salvo que el expediente lo haga: agrega al cuadro una columna para que el proveedor diga con cuál llega a cada sede o grupo de sedes y cuánto vale.
2. Sección ALCANCE DE LA PROPUESTA ECONÓMICA: entrega, instalación y pruebas en cada sede, con acta firmada.
3. Sección CANTIDAD Y LUGAR DE ENTREGA: tabla por municipio con sedes y cantidad por ítem, con total, armada con armarTabla sobre el libro de distribución del expediente. Después la relación de sedes, una fila por sede con municipio, establecimiento, sede, código DANE, zona y cantidad por ítem, con todos los municipios del grupo. Si no hay libro de distribución, la tabla por municipio entre corchetes. Cierra la sección con un renglón "[Insertar mapa de ubicación de las sedes]" y anótalo en pendientes: el ministerio pide el mapa.
4. Cuadro de cotización: ítem, descripción, unidad, cantidad, valor unitario antes de IVA, IVA y valor total, con los valores entre corchetes vacíos, más una fila de transporte e instalación global. De este cuadro sale el Excel que llena el proveedor: una fila por ítem, la cantidad y los meses solo en cifras, y sin filas de IVA ni de total, que las calcula el Excel.
5. Sección CONDICIONES GENERALES con el lugar de ejecución (municipios, cuántas sedes rurales) y los ELEMENTOS QUE DEBE ENTREGAR EL PROVEEDOR en viñetas (cotización dirigida al proyecto por su nombre e ID y no a una persona, cuadro en Excel diligenciado y copia en PDF firmada, valores discriminados con IVA y fletes hasta cada sede, ficha técnica con marca, modelo y fotografías, certificaciones exigidas, en cómputo la de un ingeniero de sistemas de que los equipos cumplen la ficha, certificado de existencia y representación legal de la cámara de comercio con no más de tres meses de expedido, RUT, firma del representante legal, forma de pago, vigencia mínima de doce meses, tiempo de entrega, garantía). Escríbelos como una lista de chequeo que el proveedor pueda seguir sin preguntar.
Si el ítem está en un acuerdo marco de Colombia Compra Eficiente, di en CONDICIONES GENERALES que el ministerio no acepta valores superiores a los de ese acuerdo. Pon el valor tope solo si está en el expediente, con su fuente. Si no, dilo en la nota para que el equipo lo consulte.
En la nota: que es el soporte del estudio de mercado y no los términos de referencia, que se envía a mínimo tres proveedores por ítem, de dónde salen las fichas, las cantidades o los perfiles, y lo que no tiene fuente (en servicios, que los roles y dedicaciones se validen con la secretaría del sector).`,
  },
] as const satisfies readonly TipoCertificado[];

export type IdCertificado = (typeof CERTIFICADOS_OXI_R)[number]["id"];

const POR_ID = new Map<string, TipoCertificado>(CERTIFICADOS_OXI_R.map((c) => [c.id, c]));

export const tipoCertificado = (id: string): TipoCertificado | undefined => POR_ID.get(id);

/** Los tipos del paquete de un proyecto, o por qué no hay. Cuáles de los propuestos van y para qué ámbitos lo decide Hugo con el expediente. */
export function certificadosDelProyecto({ modalidad }: { modalidad: Modalidad | null }):
  | { tipos: readonly TipoCertificado[]; motivo: null }
  | { tipos: readonly []; motivo: string } {
  if (modalidad === "oxi_reconstruccion") return { tipos: CERTIFICADOS_OXI_R, motivo: null };
  if (!modalidad) return { tipos: [], motivo: "Elige y guarda la modalidad para ver qué certificados pide la ART." };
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

/** Si el ámbito es solo la secretaría de planeación, que ya firma documentos fijos. Una que también lleva un sector (Planeación e Infraestructura) no cuenta. */
export const esPlaneacion = (ambito: string) =>
  /^\s*(secretar[ií]a|oficina|departamento administrativo)?\s*(departamental|municipal)?\s*(de\s+)?planeaci[oó]n(\s+(departamental|municipal))?(\s+(de|del)\s+[^,]+)?\s*$/i.test(ambito) && !/\s(e|y)\s/i.test(ambito);

/** El nombre del documento con su ámbito: "Certificado del alcalde de Apía". */
export function nombreCertificado(tipo: Pick<TipoCertificado, "id" | "nombre" | "alcance">, ambito: string) {
  const a = ambito.trim();
  if (!a || tipo.alcance === "proyecto") return tipo.nombre;
  if (tipo.alcance === "secretaria") return `Certificado de la ${a.replace(/^la\s+/i, "")}`;
  if (tipo.alcance === "grupo") return `${tipo.nombre}. ${a}`;
  return `${tipo.nombre} de ${a}`;
}

/** Quién firma, dicho para el equipo. */
export function firmaCertificado(tipo: Pick<TipoCertificado, "firma">): string {
  switch (tipo.firma) {
    case "representante":
      return "Lo firma el representante legal de la entidad.";
    case "planeacion":
      return "Lo firma la secretaría de planeación.";
    case "sectorial":
      return "Lo firma la secretaría del sector.";
    case "alcalde":
      return "Lo firma el alcalde del municipio.";
    case "planeacionEtnica":
      return "Lo firman planeación municipal y la autoridad étnica.";
    case "estructurador":
      return "La firma quien estructura el proyecto y se envía a mínimo tres proveedores.";
  }
}

/** Quién firma, dicho para Hugo, según la entidad territorial del proyecto y el ámbito del documento. */
export function quienFirma(
  tipo: Pick<TipoCertificado, "firma">,
  proyecto: { entidad: string | null; departamento: string | null; municipios: readonly string[] },
  ambito = "",
) {
  const departamental = esDepartamental(proyecto);
  const territorio = departamental
    ? `del departamento de ${proyecto.departamento ?? "[departamento]"}`
    : `del municipio de ${proyecto.municipios[0] ?? "[municipio]"}`;
  switch (tipo.firma) {
    case "representante":
      return `El ${departamental ? "gobernador" : "alcalde"}, representante legal ${territorio}.`;
    case "planeacion":
      return `La secretaría de planeación ${territorio}.`;
    case "sectorial":
      return `${ambito || "La secretaría del sector"}, ${territorio}.`;
    case "alcalde":
      return `El alcalde del municipio de ${ambito || "[municipio]"}.`;
    case "planeacionEtnica":
      return `La secretaría de planeación del municipio de ${ambito || "[municipio]"} y la autoridad étnica (gobernador del cabildo o representante legal del resguardo), cada una con su firma.`;
    case "estructurador":
      return "Quien estructura el proyecto (la unión temporal o el contribuyente), no la entidad territorial.";
  }
}

/** El ámbito tal como está en la ficha si coincide sin tildes ni mayúsculas. Así "APIA" y "Apía" son el mismo alcalde. */
export function ambitoNormalizado(ambito: string, municipios: readonly string[]): string {
  const clave = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
  const a = ambito.trim().replace(/\s+/g, " ");
  return municipios.find((m) => clave(m) === clave(a)) ?? (municipios.length ? "" : a);
}
