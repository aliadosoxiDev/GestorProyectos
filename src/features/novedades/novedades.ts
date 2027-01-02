import type { Publicacion } from "./domain/publicaciones";

/**
 * Lo nuevo de la app, contado para quien la usa. Al entrar, cada persona ve
 * las publicaciones que no ha cerrado, y todas quedan en /novedades.
 *
 * Para publicar, agrega una entrada ARRIBA con el siguiente `numero`. Si la de
 * arriba todavía no se ha desplegado, suma el cambio a esa. Una ya desplegada se
 * puede corregir, pero lo que se le agregue no le avisa a quien ya la cerró.
 *
 * Destaca hasta tres por publicación: lo que cambia una tarea de todos los días
 * o mueve algo de sitio. Con `lugar`, el cambio trae un enlace a donde se usa.
 *
 * Cómo escribir: qué puede hacer ahora la persona y dónde lo encuentra, sin
 * nombres de código. Lo que no se nota al usar la app no va aquí.
 * Ver docs/producto/novedades.md.
 */
export const NOVEDADES: readonly Publicacion[] = [
  {
    numero: 60,
    fecha: "2027-01-02",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Crea el proyecto en la MGA con lo que ya sabe Hugo",
        texto: "Abre Nuevo proyecto en la MGA de capacitación, elige el proyecto en la extensión y Hugo llena el proceso, el objeto, los municipios, la tipología y el producto principal. Revisas y guardas tú. Para tenerlo, actualiza la extensión desde el menú de tu cuenta.",
        destacado: true,
      },
    ],
  },
  {
    numero: 59,
    fecha: "2027-01-02",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Lleva a Hugo a la MGA Web",
        texto: "En el menú de tu cuenta, elige Extensión para la MGA Web y sigue los pasos. Hugo se abre al lado de la MGA, con tus proyectos y lo que les falta. Está en prueba y por ahora solo funciona en la MGA de capacitación.",
        destacado: true,
      },
      {
        tipo: "nuevo",
        titulo: "El costo de cada actividad, como lo pide la MGA",
        texto: "En Preparación, elige qué ítems del presupuesto ejecuta cada actividad y mira cuánto cuesta. En obra, pídele a Hugo que reparta un ítem entre mano de obra, materiales y equipo con su análisis de precios unitarios. Con eso la extensión puede llenar la cadena de valor.",
      },
    ],
  },
  {
    numero: 58,
    fecha: "2027-01-02",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Pide un documento escribiendo /",
        texto: "Escribe / en el chat y elige ficha, carta, acta, informe, cotización o Excel. Hugo te deja el pedido empezado para que lo completes. También hay uno para corregir el último documento y otro para saber qué falta.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 57,
    fecha: "2027-01-02",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Muéstrale a Hugo un archivo de Drive",
        texto: "En el + del chat, elige Traer de Drive. Hugo recibe una copia para esa conversación. Si el archivo ya está en el expediente, el gestor lo reconoce y no queda repetido.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 56,
    fecha: "2027-01-02",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Muéstrale un archivo a Hugo sin guardarlo en el expediente",
        texto: "En el + del chat, elige Archivo para este chat. Hugo lo usa en esa conversación. Si resulta ser un soporte, lo guardas con Pasar al expediente, debajo de tu mensaje.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "nuevo",
        titulo: "Hugo ve tus capturas de pantalla",
        texto: "Copia una captura y pégala en el chat. Hugo ve la imagen completa, no solo el texto.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "nuevo",
        titulo: "Señala un documento con @",
        texto: "Escribe @ y una palabra del nombre para decirle a Hugo sobre qué documento del expediente le hablas.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 55,
    fecha: "2027-01-01",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Los botones del chat responden al primer clic",
        texto: "Elegir el modelo, el esfuerzo o una fuente ya no pide dos clics cuando vienes de otra parte de la pantalla.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 54,
    fecha: "2027-01-01",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Claude conoce los pasos de los trabajos largos",
        texto: "Si lo conectaste, pídele que revise lo que hizo Hugo, redacte los certificados o lleve un proyecto hasta la radicación. Ahora tiene una guía para cada uno. Puede tardar un día en aparecer.",
        destacado: true,
      },
    ],
  },
  {
    numero: 53,
    fecha: "2027-01-01",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Claude puede trabajar en tus proyectos",
        texto: "Si lo conectaste, pídele que arme o corrija el presupuesto, edite el modelo MGA o corrija un capítulo. Revisas y deshaces sus cambios en el chat del proyecto. Hugo sigue igual.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "nuevo",
        titulo: "Una segunda opinión sobre lo que hizo Hugo",
        texto: "Pídele a Claude que revise la evaluación, la idea o el documento técnico. Te muestra en qué no está de acuerdo, y tú decides.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "nuevo",
        titulo: "Archivos con membrete desde Claude",
        texto: "Pídele un Word, un PDF o un Excel. Sale con el formato de Aliados Oxi y queda en el proyecto, donde Hugo también lo puede corregir.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "Claude revisa Drive por ti",
        texto: "Si acabas de subir un archivo, pídele que mire la carpeta. Pide la copia de lo que falte, sin esperar a la revisión automática.",
      },
      {
        tipo: "nuevo",
        titulo: "Crea proyectos desde Claude",
        texto: "Te avisa si ya hay uno parecido y te da el enlace para subir los documentos. También puedes preguntarle qué sigue, o pedirle que Hugo evalúe, arme el presupuesto, redacte el documento o llene los formatos.",
      },
      {
        tipo: "arreglo",
        titulo: "Una evaluación se puede aprobar sin importar cuánto esperó",
        texto: "Después de 30 días esperando revisión, aprobarla no tenía efecto. Ahora sí.",
        lugar: { carpeta: "evaluacion", pieza: "revision" },
      },
    ],
  },
  {
    numero: 52,
    fecha: "2027-01-01",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Los Excel de Hugo llegan mejor revisados",
        texto: "Antes de entregarte uno, la aplicación recalcula sus fórmulas, lo compara con el original y mira que no falten filas ni haya cifras sin fuente. Si algo no cuadra, Hugo lo corrige. Lo que debas mirar tú sale bajo su respuesta.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "Un proveedor que no cotizó ya no te daña el total",
        texto: "En un estudio de mercado, el ítem con una oferta de menos conserva su promedio y suma en el total. Puedes escribir NO COTIZADO en la casilla.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "Los Excel para mandar afuera salen limpios",
        texto: "Di para quién es, como la alcaldía o un proveedor, y el archivo sale sin la hoja de fuentes ni los nombres de archivos del equipo.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "arreglo",
        titulo: "Hugo lee bien los números escritos como texto",
        texto: "Un 1.204 guardado como texto son mil doscientos cuatro estudiantes, no uno con dos décimas. Los códigos DANE salen completos, con el cero del comienzo y sin un «.0» al final.",
      },
      {
        tipo: "mejora",
        titulo: "Las filas que agregas quedan con su lista, su filtro y su color",
        texto: "Cuando Hugo agrega filas a un Excel del proyecto, la lista para escoger, los colores y los filtros las cubren también.",
      },
      {
        tipo: "mejora",
        titulo: "Los Excel nuevos se imprimen completos",
        texto: "Cada hoja cabe en una página de ancho, acostada si la tabla es ancha.",
      },
      {
        tipo: "arreglo",
        titulo: "Si pides varios archivos, llegan todos",
        texto: "Dos archivos con nombres parecidos se tapaban y solo bajaba uno.",
      },
    ],
  },
  {
    numero: 51,
    fecha: "2026-12-31",
    cambios: [
      {
        tipo: "mejora",
        titulo: "La página de proyectos te dice qué te espera",
        texto: "Cada proyecto que necesita algo de ti trae un botón, como Revisar idea o Responder a Hugo, que te lleva directo a donde se resuelve. Arriba, Te esperan los reúne todos.",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Las siete etapas del tablero se ven a la vez",
        texto: "Ya no hay que mover el tablero hacia los lados. Las cuatro etapas finales comparten la última columna, y Aprobado y Rechazado se abren con Ver.",
        destacado: true,
      },
      {
        tipo: "nuevo",
        titulo: "Un filtro para los plazos de revisión vencidos",
        texto: "Si a un proyecto radicado se le pasó la fecha de respuesta, sale en rojo y arriba aparece Vencido con la cuenta.",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "La búsqueda encuentra más",
        texto: "Puedes escribir las palabras en cualquier orden y sin tildes, y buscar por nombre, código, entidad, departamento o municipio.",
      },
      {
        tipo: "mejora",
        titulo: "Los radicados y la tasa de aprobación están en Cifras",
        texto: "Se abren con el botón Cifras, junto a la búsqueda. Aparece cuando ya hay proyectos radicados.",
      },
      {
        tipo: "mejora",
        titulo: "El tablero explica por qué no se puede mover un proyecto",
        texto: "Si lo sueltas en una etapa que no va, te dice qué falta para que avance.",
      },
      {
        tipo: "arreglo",
        titulo: "Lo que espera tu revisión ya no se esconde",
        texto: "Si Hugo trabajaba en otra cosa del mismo proyecto, el documento o la idea por revisar dejaba de aparecer. Ahora se ven las dos cosas.",
      },
    ],
  },
  {
    numero: 50,
    fecha: "2026-12-31",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Hugo corre solo lo que sigue, si eso le pides",
        texto: "Si le dices que corra lo que depende de una actividad, la app deja quietas las que iban antes y Hugo te dice cuáles son. Si le pides correr todo el cronograma, se mueven todas.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "También corre los cronogramas marcados con X",
        texto: "Antes solo reconocía las barras de color y a veces cambiaba las X por color. Ahora las mueve y deja el archivo como lo tenías.",
        lugar: "proyecto",
      },
      {
        tipo: "arreglo",
        titulo: "Las barras del cronograma ya no salen cortadas",
        texto: "El calendario empieza en el mes donde caben todas las actividades. Si cada columna es un mes, una obra de seis meses se ve de seis columnas y no de siete.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 49,
    fecha: "2026-12-31",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Hugo te avisa si algo arranca antes de contratar a su responsable",
        texto: "Al correr un cronograma de Excel, la app mira si una actividad quedó antes del contrato de quien la hace, como unos términos de referencia de la gerencia antes de contratarla. Si pasa, sale en la lista de lo que hay que revisar.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "arreglo",
        titulo: "Las demás actividades se corren lo mismo que la que cambió",
        texto: "A veces Hugo movía el resto del cronograma por meses completos y quedaban semanas de diferencia. Ahora esa cuenta la hace la app, también si en el chat hay intentos anteriores.",
        lugar: "proyecto",
      },
      {
        tipo: "arreglo",
        titulo: "Las notas del cronograma dicen la misma fecha que las barras",
        texto: "La app pone en las notas la fecha en que quedó cada actividad. Si Hugo escribe otra que nadie dio, tiene que corregirla o te sale en la lista de lo que hay que revisar.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 48,
    fecha: "2026-12-31",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Hugo corre un cronograma de Excel más rápido y sin barras corridas",
        texto: "Dile qué fecha cambió y qué actividad arrastra a las demás. La app calcula las otras fechas, pinta las barras y conserva las duraciones, las hojas y los colores. Hugo te dice qué fechas puso él, cuáles ya pasaron y cuándo vence un plazo en días hábiles.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "arreglo",
        titulo: "Si el archivo ya quedó, Hugo no te pide que sigas",
        texto: "El botón para seguir sale solo cuando de verdad faltó algo. También se quitó un aviso que decía que un resumen había perdido sus barras cuando seguían ahí.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 47,
    fecha: "2026-12-31",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Si a Hugo no le alcanza el tiempo, no pierdes lo que hizo",
        texto: "En los pedidos largos dentro de un proyecto, Hugo para antes del límite y te entrega lo que alcanzó: el archivo como quedó, la lista de lo que hay que revisar y qué le faltó. Abajo sale un botón para que siga. Antes el pedido fallaba y había que empezar de nuevo.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 46,
    fecha: "2026-12-31",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Los cronogramas en Excel se revisan antes de entregarse",
        texto: "La aplicación compara el archivo con tu original y con las fechas que diste: que estén todas las hojas y que cada barra empiece y termine donde debe. Si algo no cuadra, Hugo lo corrige antes de dártelo. Lo que quede por mirar, como una actividad que cambió de duración, sale en una lista bajo la respuesta.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 45,
    fecha: "2026-12-31",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Hugo cambia tu Excel sin rehacerlo",
        texto: "Cuando le pides correr un cronograma o corregir un cuadro, trabaja sobre tu archivo y conserva las demás hojas, las columnas y los colores. Antes solía armar uno nuevo y se perdían hojas.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "Hugo te avisa si una fecha choca con un plazo",
        texto: "Si un plazo ya venció o un contrato no cabe en los meses que pediste, te lo dice en la respuesta, con las fechas y lo que debes confirmar. Revisa las barras antes de enviar el cronograma, porque alguna puede quedar corta.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 44,
    fecha: "2026-12-31",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Los cronogramas en Excel ya no se quedan a medias",
        texto: "A veces Hugo se quedaba sin espacio al rehacer un cronograma y te pedía repetir el pedido. Ahora pone las fechas de inicio y de fin en columnas y pinta las semanas a partir de ellas.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "Si una respuesta se corta, Hugo la retoma solo",
        texto: "En los chats del proyecto sigue desde lo último que alcanzó a hacer, sin que se lo pidas de nuevo. Puede tardar un poco más. Si tampoco le alcanza, te avisa.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 43,
    fecha: "2026-12-30",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Los plazos en meses de un cronograma llegan hasta su día",
        texto: "Hugo contaba cada mes como cuatro semanas, y un contrato de 10 meses le terminaba casi un mes antes. Ahora los cuenta de fecha a fecha, y lo que terminaba junto con el contrato se mueve con él. Revisa las fechas antes de enviar el cronograma.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 42,
    fecha: "2026-12-30",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Hugo te muestra las condiciones que propuso él",
        texto: "Si en una solicitud o una carta agrega un requisito, un plazo o un mínimo de experiencia que nadie pidió, lo ves en una lista bajo su respuesta, antes de enviar el documento. Le dices cuál no va y lo quita.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "Menos notas del equipo en los documentos para afuera",
        texto: "Hugo revisa si el documento nombra archivos de trabajo, como «el cuadro de diciembre», o deja datos por definir, y recibe el aviso para corregirlo antes de entregártelo.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 41,
    fecha: "2026-12-30",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Corregir una ficha ya no te deja un alcance por confirmar",
        texto: "En un proyecto sin alcance definido, Hugo podía proponerlo solo porque corregías una cifra de un documento. Ahora te entrega el documento, y propone el alcance cuando le dices qué cubre el proyecto.",
        destacado: true,
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "Hugo cruza los listados de dos columnas",
        texto: "Una hoja de Excel que solo trae código y cantidad, por ejemplo, ya se puede cruzar y sumar con los demás cuadros del expediente.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 40,
    fecha: "2026-12-30",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Lo que pides quitar de un documento no vuelve a aparecer",
        texto: "Si pides quitar o corregir un dato, Hugo busca el anterior en todo el documento antes de entregarlo: título, tablas, texto y firmas. Antes podía cambiarlo en la tabla y repetir el viejo en un párrafo.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 39,
    fecha: "2026-12-30",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Hugo respeta las cifras que le das para un documento",
        texto: "Si le pides una ficha, una carta o un texto con una cantidad distinta de la del alcance vigente, escribe la tuya. En su respuesta te dice cuál es la vigente y te ofrece ponerla.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 38,
    fecha: "2026-12-30",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Hugo solo cambia lo que le pides en el modelo MGA",
        texto: "Al atar un producto a sus sitios podía quitarle el código DNP, la unidad o el componente del presupuesto. Ahora deja lo demás como está, y el historial dice exactamente qué cambió.",
        destacado: true,
        lugar: { carpeta: "mga" },
      },
      {
        tipo: "mejora",
        titulo: "Hugo lee mejor los Excel del expediente",
        texto: "Reconoce en qué fila empieza cada hoja, aunque no sea la primera. Se equivoca menos al cruzar varios libros y suele contestar antes.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 37,
    fecha: "2026-12-30",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Hugo revisa cada documento después de cambiarlo",
        texto: "Compara la versión nueva con la anterior antes de contarte qué cambió. También revisa si quedó una tabla repetida, si un documento para afuera nombra archivos internos y si en el chat hay otra versión más reciente.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 36,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "El validador de ideas revisa más a fondo",
        texto: "Ahora contesta punto por punto: problema, territorio, soportes, costos y demás. También te avisa si una cifra sale de una cuenta y no se sabe de dónde vienen sus números. Es normal que haga más observaciones que antes.",
        destacado: true,
        lugar: { carpeta: "idea" },
      },
    ],
  },
  {
    numero: 35,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "El chat distingue la idea que escribiste con Claude",
        texto: "Hugo ya no dice que la propuso él, y lo que pediste cambiar aparece una sola vez en el chat.",
        destacado: true,
        lugar: { carpeta: "idea" },
      },
    ],
  },
  {
    numero: 34,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Escribe la idea con Claude y entrégala al proyecto",
        texto: "Ahora eliges: que la arme Hugo o escribirla tú con Claude, conversando. Al entregarla, Hugo revisa cifras, fuentes y alcance y te deja sus observaciones. La idea se aprueba aquí, como siempre.",
        destacado: true,
        lugar: { carpeta: "idea" },
      },
    ],
  },
  {
    numero: 33,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Pide la idea del proyecto desde Claude",
        texto: "Dile a Claude que Hugo arme la idea o haga otra versión, con lo que hayan decidido en esa conversación. Si Hugo tiene preguntas, también las contestas ahí. La idea se aprueba aquí, como siempre.",
        destacado: true,
        lugar: { carpeta: "idea" },
      },
    ],
  },
  {
    numero: 32,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "La idea ya no arrastra las sedes de antes",
        texto: "Al rehacerla con el alcance nuevo, el problema, las causas, los objetivos y la población hablan solo de lo que el proyecto cubre hoy. Lo que se contó con las sedes de antes queda en los datos por confirmar.",
        destacado: true,
        lugar: { carpeta: "idea" },
      },
    ],
  },
  {
    numero: 31,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "La evaluación de requisitos usa el alcance que confirmaron",
        texto: "Hugo ya no pide soportes de las sedes y municipios que salieron, y la carta a la entidad lleva las cifras de hoy. Si el alcance cambia después de evaluar, la página de requisitos te avisa para evaluar otra vez.",
        destacado: true,
        lugar: { carpeta: "evaluacion" },
      },
      {
        tipo: "mejora",
        titulo: "Pregúntale a Hugo qué falta y te dirá qué quedó con el alcance anterior",
        texto: "También te avisa si hay un cambio de alcance sin confirmar.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 30,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "El documento técnico sale con todos sus capítulos",
        texto: "A veces Hugo dejaba uno o dos capítulos sin escribir. Ahora los completa y, si alguno falta, te lo dice y no deja aprobar.",
        destacado: true,
        lugar: { carpeta: "documento" },
      },
    ],
  },
  {
    numero: 29,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "El documento técnico usa las sedes y cantidades del alcance",
        texto: "Hugo ya no escribe las cifras de antes aunque los soportes o la idea las traigan. Si el modelo MGA todavía las tiene, te lo dice y no deja aprobar hasta corregirlo. Vuelve a armar el modelo desde la carpeta MGA.",
        destacado: true,
        lugar: { carpeta: "documento" },
      },
    ],
  },
  {
    numero: 28,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Hugo escribe mejor y arma ideas más completas",
        texto: "Cambiamos a una versión más nueva de su modelo. Comete muchos menos errores de ortografía y las ideas salen con sus fuentes. Si una idea reciente quedó corta, vuelve a idear.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 27,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Los chats guardados desde Claude llevan su logo",
        texto: "En la lista de chats del proyecto los reconoces de un vistazo y se lee más del título.",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Hugo cotiza la dotación escolar con el alcance del proyecto",
        texto: "Pídele que cotice en el simulador y toma los municipios y las cantidades que ya confirmaron. Solo pregunta lo que falte. Si el catálogo no tiene lo que pides, te muestra lo más parecido para que elijas.",
        destacado: true,
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 26,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Claude abre los archivos que Hugo te entrega en el chat",
        texto: "Si usas Hugo desde Claude, pídele que revise un PDF, un Word o un Excel que Hugo generó en una conversación. Ya no tienes que descargarlo y adjuntarlo.",
        destacado: true,
      },
    ],
  },
  {
    numero: 25,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Diseños a tu gusto en el chat de inicio",
        texto: "Pídele a Hugo un afiche, un cronograma, un organigrama o una carta con otro diseño sin entrar a un proyecto. Sale en PDF, Hugo revisa cómo quedó y lo puedes seguir cambiando en el mismo chat.",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "El chat de inicio busca en internet y hace cuentas exactas",
        texto: "Hugo ya puede consultar normas recientes, precios y datos oficiales desde la página de inicio, y usa una calculadora para las cifras.",
        destacado: true,
      },
      {
        tipo: "arreglo",
        titulo: "Hugo cambia los documentos que ya te entregó en el chat de inicio",
        texto: "Antes, en el mensaje siguiente ya no sabía cuál archivo era. Ahora le puedes pedir el cambio en la misma conversación.",
      },
    ],
  },
  {
    numero: 24,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "La memoria del proyecto se lee y se corrige por líneas",
        texto: "En el botón Memoria, arriba del chat con Hugo, cada acuerdo sale en su propia línea. Corrígelo o bórralo ahí mismo, y deshaz el borrado si te equivocas. Si la memoria cambia mientras editas o cierras sin guardar, ya no pierdes tus cambios.",
        lugar: "proyecto",
        destacado: true,
      },
      {
        tipo: "arreglo",
        titulo: "Hugo no olvida un acuerdo si guardas la memoria al mismo tiempo",
        texto: "Si guardabas la memoria mientras Hugo anotaba lo último del chat, eso se perdía sin aviso. Ahora lo suma a tu versión.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 23,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Corrige los datos en la tarjeta antes de idear",
        texto: "Cuando Hugo propone preparar o rehacer la idea, la tarjeta muestra qué dice hoy cada dato, cómo queda y de dónde sale. Si uno está mal, cámbialo ahí mismo y confirma. Ya no hay que pedirle otra tarjeta.",
        lugar: "proyecto",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Las sedes y cantidades que corriges llegan al alcance",
        texto: "Si le das a Hugo otras sedes o cantidades para la idea, primero propone el cambio en la carpeta Alcance, si el expediente trae el listado. Confírmalo ahí para que también lo tomen el presupuesto, los formatos y los certificados.",
        lugar: { carpeta: "alcance" },
        destacado: true,
      },
      {
        tipo: "arreglo",
        titulo: "Hugo no repite la misma advertencia",
        texto: "Si algo no está en la ficha del proyecto, lo avisa una vez. Cuando ya le explicaste por qué va, sigue con tu decisión.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 22,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Las carpetas de proyectos muestran qué sigue",
        texto: "En Proyectos, al pasar por una carpeta ya no salen nombres de archivos. Sale lo que espera tu revisión, cuántos requisitos cumple si ya se evaluó y accesos a lo que se trabaja en su etapa. Tampoco tapan ya el botón para volver al tablero.",
        destacado: true,
      },
    ],
  },
  {
    numero: 21,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Los documentos de Hugo salen con sus tildes y sus eñes",
        texto: "Algunos PDF, Word y Excel salían con palabras como areas o disenios. Ahora la app revisa el texto antes de armar cada archivo. Si tienes uno que salió mal, pídele a Hugo que lo vuelva a generar y sale corregido.",
        lugar: "proyecto",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Los títulos de los documentos salen en negro",
        texto: "Hugo a veces los ponía en azul oscuro y los documentos no quedaban iguales. Ahora van en negro, salvo que le pidas otro color.",
        lugar: "proyecto",
      },
    ],
  },
  {
    numero: 20,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Cada parte del proyecto avisa si cambió el alcance",
        texto: "La idea, los formatos, el presupuesto, la MGA y el documento técnico muestran arriba qué cambió desde que se hicieron, con el botón para ponerlos al día. Si primero hay que actualizar otra parte, te lleva a ella. Si tus cifras siguen bien, usa Ya lo revisé.",
        lugar: { carpeta: "idea" },
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "El presupuesto toma las cantidades del alcance",
        texto: "Al volver a armarlo, los ítems que están en la carpeta Alcance llevan esa cantidad y su reparto por municipio. Si alguien había escrito otra antes del cambio, queda al lado con un botón para recuperarla. Las que escribas después se respetan.",
        lugar: { carpeta: "presupuesto" },
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Las metas de la MGA cuentan las sedes del alcance",
        texto: "Al volver a armar el modelo, las metas que cuentan sedes o unidades salen de la carpeta Alcance. Si una meta que fijó el equipo dice otra cifra, te lo avisa en las observaciones.",
        lugar: { carpeta: "mga" },
      },
      {
        tipo: "mejora",
        titulo: "El documento técnico y los formatos usan el alcance",
        texto: "Al volver a hacerlos, Hugo toma los municipios, las sedes y las cantidades de la carpeta Alcance. Si todavía nombran un municipio que salió, te lo dice en las observaciones del documento o en los pendientes del formato.",
        lugar: { carpeta: "documento" },
      },
    ],
  },
  {
    numero: 19,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Hugo lee presentaciones de PowerPoint",
        texto: "Ya puedes subir archivos .pptx al expediente o dejarlos en la carpeta de Drive. Hugo lee los textos, las tablas, las notas y lo que dicen las imágenes de cada diapositiva. Los que ya estaban en Drive entran solos en la próxima revisión.",
        lugar: { carpeta: "expediente" },
        destacado: true,
      },
    ],
  },
  {
    numero: 18,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Conecta a Hugo con Claude",
        texto: "En el menú de tu cuenta, abajo a la izquierda, abre Conectar con Claude. Ahí están los pasos y los dos datos que debes pegar, listos para copiar.",
        destacado: true,
      },
    ],
  },
  {
    numero: 17,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "La idea sale con el alcance que confirmó el equipo",
        texto: "Al rehacer la idea, Hugo usa los municipios, las sedes y las cantidades de la carpeta Alcance aunque un documento viejo diga otra cosa. Si la idea nueva nombra un municipio que salió o no trae los totales, te lo avisa en las observaciones.",
        lugar: { carpeta: "idea" },
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Hugo te dice qué hay que rehacer cuando cambia el alcance",
        texto: "Pregúntale en el chat. Te cuenta qué documentos conservan las cifras viejas, porque ninguno se actualiza solo, y qué componentes de la idea faltan por confirmar en el alcance.",
        lugar: { carpeta: "alcance" },
      },
    ],
  },
  {
    numero: 16,
    fecha: "2026-12-29",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Certificados te dice qué sigue",
        texto: "Al abrir la carpeta ves en una tarjeta en qué va el paquete y un solo botón con lo que toca hacer. También cuántos documentos tienen Word, cuántos faltan y qué queda por resolver antes de enviarlo.",
        lugar: { carpeta: "certificados" },
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Redacta de una vez todos los certificados que faltan",
        texto: "Si se detuvo la redacción, Hugo puede retomar todos los documentos que faltan con un solo botón. Los que ya están listos no cambian.",
        lugar: { carpeta: "certificados" },
      },
      {
        tipo: "nuevo",
        titulo: "Revisa los puntos de los certificados uno tras otro",
        texto: "Con Revisar los puntos lees lo que falta en cada documento y pasas al siguiente sin abrirlos uno por uno. Lo que venía de antes y no dice quién lo resuelve aparece como sin clasificar, porque puede haber algo que impida firmar.",
        lugar: { carpeta: "certificados" },
      },
      {
        tipo: "mejora",
        titulo: "Todos los certificados en una lista que se filtra y se busca",
        texto: "Mira solo los que están por revisar, sin Word o quitados, o busca un municipio o un tema. Si falta un documento que el equipo quitó, lo devuelves desde el mismo aviso.",
        lugar: { carpeta: "certificados" },
      },
      {
        tipo: "mejora",
        titulo: "Confirma la propuesta de certificados en tres pasos",
        texto: "Primero revisas las sedes del anexo, luego ajustas los documentos y al final verificas el nombre y el ID MGA. El total y los botones para confirmar quedan siempre a la vista.",
        lugar: { carpeta: "certificados" },
      },
      {
        tipo: "arreglo",
        titulo: "Una sola barra de desplazamiento",
        texto: "En Certificados aparecían dos barras de desplazamiento juntas. Ahora cada pantalla muestra solo la suya.",
        lugar: { carpeta: "certificados" },
      },
    ],
  },
  {
    numero: 15,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Portada nueva en la Biblioteca",
        texto: "La normativa externa y el conocimiento de Aliados Oxi están lado a lado, y los archivos recientes dicen de dónde vienen. Ver todos los archivos ahora está junto al buscador.",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Distingue más fácil los documentos de la Biblioteca",
        texto: "Las carpetas de la Biblioteca se abren en lista, con el título más completo y la modalidad, la vinculación y la fase de cada documento. Si prefieres la cuadrícula, la cambias arriba a la derecha.",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Te avisa si la fuente retiró un documento",
        texto: "Si la ART o el DNP dejan de publicar un documento, lo ves marcado como Retirado de la fuente antes de abrirlo o descargarlo.",
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "Busca en la Biblioteca con palabras sueltas",
        texto: "Ya no tienes que escribir el nombre exacto: matriz riesgos encuentra la matriz de análisis de riesgos. También puedes buscar por etiquetas como OxI ordinaria.",
      },
    ],
  },
  {
    numero: 14,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "mejora",
        titulo: "La carpeta de Drive te dice si está al día",
        texto: "En el expediente ves en una frase si la carpeta está al día y cuántos archivos tiene listos Hugo. Si algún archivo requiere atención, aparece aparte con su motivo.",
        lugar: { carpeta: "expediente" },
        destacado: true,
      },
    ],
  },
  {
    numero: 13,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Los certificados salen con las sedes del alcance",
        texto: "Si el proyecto tiene un alcance confirmado, el anexo, los certificados y las cotizaciones llevan solo esas sedes y sus cantidades. Ya no tienes que escribirle a Hugo cuáles sacar.",
        lugar: { carpeta: "certificados" },
        destacado: true,
      },
      {
        tipo: "nuevo",
        titulo: "Te avisa qué quedó hecho con el alcance anterior",
        texto: "Cuando confirmas un cambio, la carpeta Alcance te muestra qué se hizo antes, como la idea o el presupuesto. Puedes rehacerlo o marcar que ya lo revisaste.",
        lugar: { carpeta: "alcance" },
        destacado: true,
      },
    ],
  },
  {
    numero: 12,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Alcance: qué sedes cubre el proyecto",
        texto: "Cuando salga un municipio, cambie una cantidad o llegue un listado nuevo, cuéntaselo a Hugo en el chat o a Claude. Te deja el cambio en la carpeta Alcance, con lo que entra y lo que sale. Al confirmarlo queda con tu nombre, y Hugo usa esas cifras en los chats aunque un documento viejo diga otra cosa.",
        lugar: { carpeta: "alcance" },
        destacado: true,
      },
    ],
  },
  {
    numero: 11,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Hugo te dice cuándo está sin servicio",
        texto: "Antes te pedía escribir el mensaje de nuevo aunque el problema no fuera tuyo. Ahora te avisa que está sin servicio, para que no lo repitas y vuelvas más tarde.",
        destacado: true,
      },
    ],
  },
  {
    numero: 10,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Lo que haces en Claude aparece solo en Hugo",
        texto: "Ya no tienes que recargar la página. Las notas y los certificados que guardes desde Claude aparecen al volver al proyecto, o en unos segundos si lo tienes a la vista. También los mensajes que escriba otra persona en los chats.",
        lugar: "proyecto",
        destacado: true,
      },
    ],
  },
  {
    numero: 9,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Certificados solo con las sedes de tu proyecto",
        texto: "Si el proyecto cubre una parte de las sedes del libro, escríbelo en las indicaciones al preparar la propuesta, por ejemplo: solo las sedes habitables. El anexo y las cifras de todos los documentos salen de esas sedes, y la carpeta te dice cuáles entraron.",
        lugar: { carpeta: "certificados" },
        destacado: true,
      },
      {
        tipo: "arreglo",
        titulo: "Las donaciones ya no cuentan como lo que entrega el proyecto",
        texto: "Hugo las trata como otra fuente de financiación, para que las revises antes de firmar.",
        lugar: { carpeta: "certificados" },
      },
    ],
  },
  {
    numero: 8,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Redacta los certificados en Claude",
        texto: "Pídele a Claude que prepare el paquete de un proyecto. Cuando esté la propuesta, revísala en la carpeta Certificados y pulsa Redactar en Claude. Cada certificado que termines allá llega a la carpeta en Word, con sus tablas y lo que falta por revisar. Por ahora solo en Reconstrucción. Si Claude no muestra la opción, desconecta y vuelve a conectar a Hugo.",
        lugar: { carpeta: "certificados" },
        destacado: true,
      },
    ],
  },
  {
    numero: 7,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Consulta tus proyectos desde Claude",
        texto: "Conecta a Hugo en tu cuenta de Claude y pregúntale por todo lo de un proyecto: la idea, el expediente, la evaluación, el presupuesto, los certificados, el documento técnico, la radicación y los chats. También por la normativa y los precios. Si algo te sirve, pídele que lo guarde y queda como un chat del proyecto para todo el equipo. Confirma cada cifra en el documento que cite. Pídele a Daniel los datos para conectarte.",
        destacado: true,
      },
    ],
  },
  {
    numero: 6,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Pídele a Hugo un PDF con el diseño que quieras",
        texto: "Puedes elegir colores, letra, tamaño de página, membrete, fondo y distribución, o pedirle que copie el diseño de un archivo del expediente. Hugo mira cómo quedó, lo corrige y te dice si algo no salió. Dale una revisada antes de enviarlo.",
        lugar: "proyecto",
        destacado: true,
      },
    ],
  },
  {
    numero: 5,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Hugo diseña cronogramas, organigramas y plegables en PDF",
        texto: "Pídeselos en el chat del proyecto y luego dile qué cambiar. Revisa cómo quedó la página antes de enviarla. Las cartas y los informes siguen saliendo también en Word.",
        lugar: "proyecto",
        destacado: true,
      },
    ],
  },
  {
    numero: 4,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Los árboles de problemas y de objetivos, dibujados",
        texto: "Están en la carpeta MGA desde que apruebas la idea. Muestran qué objetivo atiende cada causa, y en Estructuración y Formulación se corrigen ahí mismo.",
        lugar: { carpeta: "mga", pieza: "arboles" },
        destacado: true,
      },
    ],
  },
  {
    numero: 3,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Hugo entrega gráficas en PDF y PNG",
        texto: "Pídele una gráfica en el chat y descárgala, o pídele que la incluya en una ficha o un informe con su explicación debajo.",
        lugar: "proyecto",
      },
      {
        tipo: "nuevo",
        titulo: "Un Excel para que el proveedor cotice",
        texto: "Está junto al Word de cada solicitud lista en Certificados, con las celdas por llenar en amarillo y los totales con fórmula.",
        lugar: { carpeta: "certificados" },
        destacado: true,
      },
      {
        tipo: "nuevo",
        titulo: "Cambios en un solo certificado",
        texto: "Escribe qué cambiar y Hugo rehace ese documento, no todo el paquete. También puede redactar solo los que faltan.",
        lugar: { carpeta: "certificados" },
        destacado: true,
      },
      {
        tipo: "nuevo",
        titulo: "Cambiar el nombre de una idea aprobada",
        texto: "Pídeselo a Hugo mientras el proyecto siga en Ideación. La idea sigue aprobada y el cambio se puede deshacer.",
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "La carpeta MGA sigue los módulos de la MGA Web",
        texto: "Ahora tiene Identificación, Preparación, Evaluación y Programación. La carpeta que se llamaba Evaluación ahora es Requisitos y revisión.",
        lugar: { carpeta: "mga" },
        destacado: true,
      },
      {
        tipo: "mejora",
        titulo: "ID MGA y BPIN por separado",
        texto: "Son dos campos distintos en los datos del proyecto. Los certificados usan el ID MGA.",
        lugar: "proyecto",
      },
      {
        tipo: "mejora",
        titulo: "Hugo no repite los formatos que ya están",
        texto: "Reconoce los que subiste a mano o desde Drive y los muestra aparte. Si quieres, puede llenarlos de todos modos.",
        lugar: { carpeta: "idea", pieza: "formatos" },
      },
      {
        tipo: "nuevo",
        titulo: "Novedades de la app",
        texto: "Este aviso aparece cuando hay algo nuevo. Para volver a leerlo, abre el menú de tu cuenta y entra a Novedades.",
      },
    ],
  },
  {
    numero: 2,
    fecha: "2026-12-26",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Certificados desde el chat",
        texto: "Hugo propone el paquete de certificados en cualquier etapa, también en Ideación, y lo empieza cuando lo confirmas.",
        lugar: "proyecto",
        destacado: true,
      },
      {
        tipo: "nuevo",
        titulo: "Aviso en cifras sin confirmar",
        texto: "Si Hugo da una cifra que solo recuerda de otro chat y no la volvió a leer, la respuesta lo avisa.",
        lugar: "proyecto",
      },
      {
        tipo: "arreglo",
        titulo: "Certificados incompletos",
        texto: "Un certificado al que le falta una parte ya no aparece como listo. Hugo lo corrige o avisa que falló.",
        lugar: { carpeta: "certificados" },
      },
    ],
  },
  {
    numero: 1,
    fecha: "2026-12-25",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Drive más claro en el expediente",
        texto: "La tarjeta de la carpeta muestra qué puede leer Hugo, qué falta por leer y qué requiere atención. También puedes dar acceso a la carpeta desde ahí.",
        lugar: { carpeta: "expediente" },
        destacado: true,
      },
      {
        tipo: "nuevo",
        titulo: "Archivos sueltos de Drive",
        texto: "Puedes elegir archivos sin vincular toda la carpeta. Se copian una sola vez y no se sincronizan.",
        lugar: { carpeta: "expediente" },
      },
      {
        tipo: "nuevo",
        titulo: "Detener a Hugo",
        texto: "El escritorio del proyecto lista lo que Hugo tiene en marcha y cada trabajo se puede detener.",
        lugar: "proyecto",
        destacado: true,
      },
      {
        tipo: "nuevo",
        titulo: "Fichas, informes y Excel desde el chat",
        texto: "Hugo entrega el documento en la misma respuesta y dice qué supuso para armarlo.",
        lugar: "proyecto",
      },
      {
        tipo: "arreglo",
        titulo: "Documentos repetidos al vincular Drive",
        texto: "Lo que ya habías subido a mano se enlaza con el archivo de Drive en vez de copiarse otra vez.",
        lugar: { carpeta: "expediente" },
      },
    ],
  },
];

/** La más reciente. */
export const ULTIMA_PUBLICACION = NOVEDADES[0].numero;
