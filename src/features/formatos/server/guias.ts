import "server-only";
import type { IdFormato } from "../domain/catalogo";

/**
 * Cómo se llena cada formato. Las celdas salen de los originales de la ART
 * (carpeta "1. Formatos Obras por Impuestos MGA"). Si la ART cambia un
 * formato, la sincronización trae el original nuevo y estas guías se revisan
 * contra su texto. Si cambia el nombre de una hoja, el llenado falla y lo dice.
 */

const CERTIFICADO = `Es un modelo de certificado que firma la entidad territorial. Viene de un proyecto de ejemplo (dotación TIC de instituciones educativas en Risaralda, Caldas y Quindío): reemplaza todo lo que sea de ese ejemplo (nombre del proyecto, instituciones, municipios, sector) por lo del proyecto. Si el proyecto no es del sector educativo, adapta las frases que hablan de sedes educativas, del Ministerio de Educación o de la Secretaría de Educación al sector y al ministerio que corresponden, sin cambiar lo que certifica. La referencia ("Presentación de proyecto en fase de ...") va con la fase y la opción del proyecto si se conocen. Si después de "identificado así:" hay una imagen del modelo o un párrafo vacío, escribe ahí la identificación del proyecto: nombre, municipios y departamento, sector y valor estimado si se conoce. Lo que solo sabe la entidad (nombre de quien firma, número de docentes, fecha de expedición) queda con el marcador "……" y va en pendientes.`;

const CARTA = `Es la carta con que el contribuyente presenta el proyecto a la ART, en papelería de la empresa. Llena el nombre del proyecto, la ciudad (la capital del departamento del proyecto si no hay otra) y el valor y el tiempo de ejecución del presupuesto y el cronograma del proyecto. Si no vienen o el total está por confirmar, usa lo que traiga la idea (valor estimado si hay un costo estimado con fuente, tiempo de ejecución si lo dice) y pon en pendientes confirmarlo con el presupuesto. El ID MGA no existe todavía: déjalo vacío y ponlo en pendientes. Quien firma es el representante legal del contribuyente: si el contribuyente no se conoce, deja "XXXXXX" y ponlo en pendientes. Quita las instrucciones de la plantilla entre paréntesis que no aplican.`;

const CARTA_OXI_R = `${CARTA} Es la carta de OXI-R (Decreto 1389 de 2026), una sola para Fiducia y Convenio: en la referencia y en la columna "Opción del Mecanismo" deja solo la opción del proyecto si se conoce (y borra la otra). Si no se conoce, déjalas y pon en pendientes que la opción la elige el contribuyente. "Sector" va con la línea de inversión del proyecto. Quita la nota de vivienda de interés social si el proyecto no es de esa línea.`;

export const GUIAS: Record<IdFormato, string> = {
  "plantilla-requerimientos-mga": `Es la plantilla en Excel con los capítulos de la MGA, para pasarlos después a la MGA Web. Llénala con el perfil de la idea. Si el proyecto ya tiene modelo MGA, el código escribe encima de lo tuyo la problemática, los participantes, la población, los objetivos, la cadena de valor, la alternativa con su análisis técnico, la localización y los riesgos: llénalas igual, por si el modelo no las trae. Celdas:
- Hoja "Nombre del proyecto": B2 proceso (construcción, mejoramiento, dotación...), B3 objeto, B4 región (usa la tabla de regiones de las filas 10 a 15 de la misma hoja), B5 sector, B6 tipo de inversión, B7 tipología.
- Hoja "Plan de Desarrollo": B4 a B8 Plan Nacional de Desarrollo (nombre, pacto o transformación, línea, programa y productos del catálogo MGA), B12 a B15 plan departamental (departamento, nombre, estrategia, programa), B19 a B22 plan municipal. Solo con lo que traiga la alineación de la idea o la investigación. Lo demás, a pendientes.
- Hoja "Problemática": B3 problema central. Causas directas en D3, D5, D7, D9 y D11 (una por celda). Causas indirectas en la columna E, en las dos filas de su causa directa (E3 y E4 para la de D3, E5 y E6 para la de D5...). Efectos directos en D14, D16, D18, D20 y D22, y los indirectos en la columna E de las mismas dos filas. B26 descripción de la situación existente. B37 magnitud actual del problema con sus indicadores y cifras con fuente.
- Hoja "Participantes": filas 3 a 10, B actor (Nacional, Departamental, Municipal u Otro), C entidad, D posición (Cooperante, Beneficiario, Oponente o Perjudicado), E intereses o expectativas, F contribución o gestión. Incluye la entidad territorial, la comunidad beneficiaria, el contribuyente si se conoce, la ART y el ministerio del sector. B12 cómo se coordinan.
- Hoja "Población": C4 a C11 población afectada (número, fuente, región, departamento, municipio, centro poblado, resguardo, localización específica) y C15 a C22 la población objetivo. Filas 27 a 50: número de personas por característica en D y su fuente en E, solo con cifras con fuente.
- Hoja "Objetivos": C5 objetivo general. Fila 8: B8 indicador del objetivo general, C8 unidad de medida, D8 meta, E8 tipo de fuente, F8 fuente de verificación. C16 a C20 el objetivo específico de cada causa directa, en el mismo orden de las causas (la columna B ya las trae por fórmula).
- Hoja "Alternativa": C3 nombre de la alternativa propuesta y D3 "X". Si la idea descartó otra, va en C4.
- Hoja "Análisis técnico alternativa": B3 resumen técnico de la alternativa con sus productos.
- Hoja "Localización": C4 región, C5 departamento, C6 municipio, C7 centro poblado, C8 resguardo, C9 localización específica. D13 a D26 "X" en los factores que pesaron en la localización. Filas 31 en adelante: un renglón por municipio (B región, C departamento, D municipio, E centro poblado, F resguardo, G localización específica, H latitud, I longitud). Las filas 31 a 33 traen datos de un ejemplo: reemplázalos, y borra (valor vacío) los que sobren.
- Hoja "Cadena de valor": por cada objetivo específico (la columna A lo trae por fórmula en A3, A15, A27, A39 y A51) hasta tres productos del catálogo MGA en B3, B7 y B11 (B15, B19 y B23 para el segundo, y así), y sus actividades en la columna C, una por fila, en las filas de su objetivo (C3 a C14 para el primero, C15 a C26 para el segundo...).
- Hoja "Riesgos": filas 5 a 13 riesgos del objetivo general, 17 a 25 del producto 1, 29 a 37 del producto 2, 41 a 49 del producto 3, 53 a 61 de la actividad 1 y 65 a 72 de la actividad 2. Columnas: A tipo (Administrativos, Financieros, Asociados a fenómenos de origen natural, Operacionales, Legales, Ambientales, De costos, De calendario, De mercado, Políticos, Sociales), B descripción, C probabilidad (1 Raro a 5 Casi seguro), D impacto (1 Insignificante a 5 Catastrófico), E efectos, F medidas de mitigación.
No toques Presupuesto, Necesidades, Indicadores ni Fuentes de financiación: necesitan costos y metas que todavía no existen.`,

  "anexo-8-matriz-riesgos": `Es el Anexo 8, matriz de análisis de riesgo de desastres. Celdas:
- Hoja "1. Identif_ evaluac amenaza": C4 nombre del proyecto. N4 código ID MGA (no existe todavía: a pendientes). C6, N6, C7 y N7 responsable del diligenciamiento, cargo, correo y teléfono (a pendientes). Filas 10 a 14: "X" en la celda vacía junto al sector del proyecto. L20 "Si" o "No" según haya antecedentes de amenazas en la zona. Filas 22 a 41, una por amenaza: D tipo de evento (Natural, Socio-natural o Antrópico, como en la hoja "Listas"), H fuente de información (de la lista de fuentes de la hoja "Listas") y K si hay estudios que pronostican su ocurrencia. Q43 y Q45 la respuesta a cada pregunta (Si o No). Cuadro 2, filas 55 a 72: "X" en la columna de la frecuencia (G a K, 0 a 4) y de la intensidad (L a P, 0 a 4) de cada amenaza, y en Q la valoración (Alta, Media o Baja).
- Hoja "2. Análisis de vulnerabilidad": G7, G9 a G13, G15 y G16 "SI" o "NO".
- Hoja "3. Evaluación del riesgo": "X" en H6, H7 o H8 según el nivel de riesgo (alto, medio o bajo).
Valora solo las amenazas que la investigación o los documentos muestren para el territorio (en Reconstrucción, la emergencia que motiva el proyecto). Lo que dependa de los diseños, a pendientes.`,

  "anexo-6-carta-prefactibilidad-fiducia": CARTA,
  "anexo-19-carta-prefactibilidad-convenio": CARTA,
  "carta-presentacion-factibilidad": CARTA,
  "anexo-22-carta-factibilidad-convenio": CARTA,
  "anexo-9-oxi-r-carta-prefactibilidad": CARTA_OXI_R,
  "anexo-10-oxi-r-carta-factibilidad": `${CARTA_OXI_R} La fase de la referencia es factibilidad. El ministerio del sector reemplaza "XXXXX".`,

  "certificado-alcalde": `${CERTIFICADO} Lo firma el alcalde del municipio del proyecto.`,
  "certificado-gobernador": `${CERTIFICADO} Lo firma el gobernador del departamento del proyecto.`,
  "certificado-planeacion-municipal": `${CERTIFICADO} Lo firma la secretaría de planeación del municipio. La tabla de línea estratégica, componente y programa va con el plan de desarrollo municipal de la alineación de la idea. Si la idea no trae el plan municipal, deja la tabla y ponla en pendientes.`,
  "certificado-planeacion-departamental": `${CERTIFICADO} Lo firma la secretaría de planeación del departamento. La tabla de línea estratégica, componente y programa va con el plan de desarrollo departamental de la alineación de la idea. Si la idea no lo trae, deja la tabla y ponla en pendientes.`,
  "certificado-secretaria-educacion": `${CERTIFICADO} Lo firma la secretaría de educación certificada (departamental o municipal). Nombra las instituciones y sedes que diga la idea. La planta de cargos, los servicios públicos y la conectividad de cada sede las certifica la secretaría: a pendientes si la idea no las trae con fuente.`,
  "certificado-plan-etnodesarrollo": `${CERTIFICADO} Lo firman la secretaría de planeación y la autoridad étnica. Nombra la comunidad que diga la idea. El nombre del plan de vida o de etnodesarrollo, a pendientes si no hay fuente.`,

  "encuesta-diagnostico-dotacion-ie": `Es la encuesta con que se diagnostica en campo cada institución educativa que recibe dotación. Llena lo que se sabe sin ir a campo: entidad territorial, municipio, institución educativa y sedes que nombre la idea, y en "Ubicación geográfica" y "Educación en el municipio" los datos del municipio que traiga la investigación con fuente (extensión, clima, densidad, división política). Deja en blanco lo que se toma en la visita (persona encuestada, inventario, estado de las aulas) y pon en pendientes que la encuesta se completa en campo.`,

  "cuadros-diagnostico-educacion": `Son los cuadros con la dotación por sede. Cada bloque (filas 16 a 32, 34 a 47 y 51 a 56) es un departamento: en las filas vacías de cada bloque va una sede por fila (A municipio, B institución educativa, C código DANE, D código de la institución, E sede, F a K cantidades de tablets, portátiles de estudiantes y docentes, kits de robótica, mobiliario y horas de apropiación, L a Q conectividad). Llena solo las instituciones y sedes que nombre la idea, y las cantidades solo si la idea las trae. Los códigos DANE y lo demás, a pendientes.`,
};
