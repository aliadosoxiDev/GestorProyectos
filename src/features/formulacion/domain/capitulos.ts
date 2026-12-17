/**
 * Capítulos del documento técnico, en el orden de la plantilla de la
 * biblioteca (`13. Plantilla Documento Técnico.docx`). El título lo pone la
 * app: el agente solo redacta el contenido de cada uno.
 */
export const CAPITULOS = [
  {
    id: "introduccion",
    titulo: "Introducción",
    numerado: false,
    guia: "Qué es el proyecto, dónde, para quién, por qué mecanismo se financia (Obras por Impuestos) y qué contiene este documento. Una página como mucho.",
  },
  {
    id: "politica",
    titulo: "Contribución a la política pública",
    numerado: true,
    guia: "Un apartado de nivel 2 por cada instrumento (Plan Nacional de Desarrollo, plan departamental, plan municipal, plan sectorial o de reconstrucción) con el programa o la meta a la que aporta y cómo. Solo instrumentos y metas que aparezcan en las fuentes.",
  },
  {
    id: "justificacion",
    titulo: "Justificación",
    numerado: true,
    guia: "Por qué el proyecto es necesario ahora: la situación del territorio, la emergencia a la que responde si es de Reconstrucción y por qué la alternativa elegida es la adecuada.",
  },
  {
    id: "problema",
    titulo: "Identificación del problema o necesidad",
    numerado: true,
    guia: "Apartados: Descripción del problema (nivel 2), Árbol de problema del proyecto (nivel 3, con un bloque arbol de problemas), Descripción de la situación existente con respecto al problema (nivel 3) y Magnitud actual del problema (nivel 3, con cifras y su fuente).",
  },
  {
    id: "objetivos",
    titulo: "Objetivos del proyecto",
    numerado: true,
    guia: "Apartados de nivel 2: Objetivo general (el problema en positivo), Objetivos específicos (uno por causa directa, en lista) y Árbol de objetivos (con un bloque arbol de objetivos).",
  },
  {
    id: "diagnostico",
    titulo: "Diagnóstico de las zonas de influencia del proyecto",
    numerado: true,
    guia: "El sector en la zona de influencia con indicadores comparados (tabla), y por cada municipio: aspecto socioeconómico, el sector en el municipio, calidad del servicio y, si hay sedes o lugares beneficiarios, su caracterización, infraestructura y lo que se va a entregar. Solo cifras con fuente.",
  },
  {
    id: "poblacion",
    titulo: "Población objetivo del proyecto",
    numerado: true,
    guia: "Población afectada y objetivo, con cantidad, fuente y caracterización (edad, sexo, zona, grupos étnicos o vulnerables) en tabla si hay datos.",
  },
  {
    id: "alternativa",
    titulo: "Alternativas de solución",
    numerado: true,
    guia: "La alternativa elegida y por qué. Metodología para desarrollarla con un apartado de nivel 3 por componente (bien o servicio que entrega), el consolidado por sede o sitio de intervención (tabla), el aseguramiento de los bienes y, si aplica, el uso y la apropiación de lo entregado por la comunidad.",
  },
  {
    id: "involucrados",
    titulo: "Análisis de involucrados",
    numerado: true,
    guia: "Tabla de involucrados (actor, entidad, posición cooperante u oponente, intereses o expectativas y contribución o gestión) y un párrafo de análisis. Incluye entidad territorial, contribuyente, comunidad beneficiaria, ministerio sectorial y la ART o la UNGRD según la modalidad.",
  },
  {
    id: "presupuesto",
    titulo: "Presupuesto general del proyecto",
    numerado: true,
    guia: "Valor total en letras y en números, qué componentes pesan más y por qué, y la estructura de costos de la modalidad (gerencia, interventoría, pólizas, fiducia, contingente y gastos financieros). Las funciones del equipo de trabajo, un apartado de nivel 3 por rol. Con presupuesto de Estructuración, sus tablas las pone el código: tú escribes el texto. Sin él, tabla por componente con valor y participación si el expediente trae las cifras, y si no, por confirmar sin inventar cifras.",
  },
  {
    id: "cadena",
    titulo: "Cadena de valor",
    numerado: true,
    guia: "Tabla que relaciona cada objetivo específico con sus productos, actividades e indicador de producto. Usa nombres de productos del catálogo de la MGA cuando los conozcas por las fuentes.",
  },
  {
    id: "riesgos",
    titulo: "Análisis de riesgos",
    numerado: true,
    guia: "Tabla de riesgos con la estructura de la matriz de riesgos de la biblioteca: tipo, descripción, probabilidad, impacto, efectos y medidas de mitigación. Riesgos propios del proyecto, no genéricos.",
  },
  {
    id: "sostenibilidad",
    titulo: "Sostenibilidad del proyecto",
    numerado: true,
    guia: "Quién opera y mantiene lo que se entrega, con qué recursos y qué compromisos de la entidad territorial lo respaldan.",
  },
  {
    id: "resultados",
    titulo: "Resultados e impactos esperados",
    numerado: true,
    guia: "Apartados de nivel 2: Impactos a corto plazo, Impactos a mediano plazo y Productos e indicadores esperados (tabla con producto, indicador, unidad y meta).",
  },
  {
    id: "cronograma",
    titulo: "Cronograma",
    numerado: true,
    guia: "Cómo se organiza la ejecución: las etapas (preparación, gerencia, interventoría, ejecución y cierre), qué actividades van en la ruta crítica y la duración total. Con cronograma de Estructuración, su tabla la pone el código: tú escribes el texto. Sin él, tabla de 4 a 5 columnas con las actividades por etapa, su duración y el rango de meses en que ocurren (no una columna por mes). La duración total debe coincidir con la del proyecto.",
  },
  {
    id: "indicadores",
    titulo: "Indicadores de gestión",
    numerado: true,
    guia: "Tabla de indicadores de gestión con nombre, fórmula o medición, unidad, meta y periodicidad.",
  },
] as const;

export type Capitulo = (typeof CAPITULOS)[number];
export type IdCapitulo = Capitulo["id"];

export const IDS_CAPITULOS = CAPITULOS.map((c) => c.id) as [IdCapitulo, ...IdCapitulo[]];

export const capituloPorId = (id: string): Capitulo | undefined => CAPITULOS.find((c) => c.id === id);

/**
 * Cómo se reparte la redacción entre llamadas al modelo. Cada grupo es una
 * llamada con el mismo contexto en caché, así ninguna respuesta es demasiado
 * larga y una corrección solo repite los grupos con observaciones. El primero
 * fija los datos generales y los árboles.
 */
export const GRUPOS = [
  { id: "planteamiento", capitulos: ["introduccion", "politica", "justificacion", "problema", "objetivos"] },
  { id: "diagnostico", capitulos: ["diagnostico", "poblacion"] },
  { id: "solucion", capitulos: ["alternativa", "involucrados", "presupuesto", "cadena"] },
  { id: "gestion", capitulos: ["riesgos", "sostenibilidad", "resultados", "cronograma", "indicadores"] },
] as const satisfies readonly { id: string; capitulos: readonly IdCapitulo[] }[];

export type Grupo = (typeof GRUPOS)[number];
export type IdGrupo = Grupo["id"];

/** El grupo que redacta un capítulo. */
export const grupoDe = (capitulo: string): Grupo | undefined =>
  GRUPOS.find((g) => (g.capitulos as readonly string[]).includes(capitulo));
