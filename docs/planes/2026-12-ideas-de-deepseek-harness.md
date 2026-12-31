# Ideas de DeepSeek Harness para Hugo

El 30 de diciembre de 2026 se comparó a Hugo con
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), porque en producción usa un
modelo de DeepSeek. Se tomaron ideas de diseño. No se copió código ni se agregó como dependencia: es
un harness para programar y no conoce el modelo MGA ni los expedientes.

## Lo que ya está

Cómo funciona hoy está en
[Los agentes](../arquitectura/agentes.md#cómo-se-le-facilita-usarlas-bien), y cuánto mejoró, en
[la guía del eval](../operaciones/eval-chat.md#los-casos).

- **Un control común para todas las herramientas.** Del harness salen el paso único por el que cruza
  cada llamada, el tiempo límite, los errores uniformes y el aviso por repetir la misma llamada. El
  aviso por tres fallos seguidos es nuestro.
- **Herramientas más difíciles de usar mal.** Los cambios concretos salieron de los fallos de Hugo en
  las trazas y en la medición, no del harness.
- **Hugo respeta la cifra que le dan para un documento.** No viene del harness: salió al medir la lista de
  pendientes. Si la cifra no es la del alcance vigente, escribe la que le dieron, avisa cuál es la vigente
  y ofrece ponerla. Con DeepSeek 1214, las cantidades de equipos pedidas quedaron en 5 de 8 fichas y 0 de 5 párrafos
  antes de la regla, y en 8 de 8 y 5 de 5 después. Sin una cifra del equipo siguió usando la vigente en 8 de
  8 casos. La regla no vale para los certificados de la entidad, el presupuesto ni el modelo MGA, y esa
  parte no se midió.
- **Lo que el equipo pide quitar no vuelve a aparecer.** Tampoco viene del harness. Hugo quitaba un dato de
  la tabla y lo volvía a escribir en una frase que agregaba con datos del proyecto, donde seguía el viejo.
  Ahora lo declara y [el código lo busca](../producto/documentos-de-hugo.md#lo-que-pidieron-quitar). Con
  DeepSeek 1214, quedaba algún dato viejo en 3 de 27 fichas, y en 0 de 40 después, sin tardar más. La muestra
  es chica para medir la mejora con precisión, pero en una de esas 40 se vio a la revisión atrapar el fallo.

## Lo que se descartó

- **Guardar aparte los resultados largos.** De unos 5.900 en las trazas locales, uno pasó de 50.000
  caracteres. Se reconsidera si una herramienta nueva devuelve textos largos sin entregarlos por tramos.
- **Subagentes.** Sigue vigente
  [un solo agente con flujos durables](../decisiones/2026-12-un-agente-con-flujos-durables.md).
- **Guías que se abren cuando hacen falta.** Las instrucciones y las herramientas fijas son el 69 % de la
  primera petición, pero sacarlas casi no ahorra. Demora de la primera palabra con DeepSeek 1214 en
  DeepInfra, mediana de cinco peticiones de Estructuración, el 30 de diciembre de 2026:

  | Petición | Tokens | Sin caché | Con caché |
  |---|---|---|---|
  | Completa | 69.500 | 1,2 s | 0,7 s |
  | Sin documentos, LaTeX, simulador ni cotización | 54.300 | 1,0 s | 0,6 s |
  | Además sin el modelo MGA | 43.300 | 0,9 s | 0,5 s |

  Abrir una guía cuesta un paso más, y un paso tarda unos 4 segundos. El ahorro en dinero es de menos
  de 0,3 centavos de dólar por turno. Se reconsidera si `pnpm eval:chat` muestra que Hugo se confunde
  por tener tantas instrucciones, o si se cambia a un proveedor sin caché. Lo que no se midió es si
  con menos instrucciones contesta mejor.
- **Lista de pendientes por turno.** Hugo no se salta puntos. El 30 de diciembre de 2026 se corrieron con
  DeepSeek 1214 cinco pedidos de 8 a 10 puntos, tres veces cada uno, y se comparó cada punto con lo que
  quedó en el modelo, en el contenido del documento o en la respuesta.

  | Pedido | Puntos cumplidos |
  |---|---|
  | Diez correcciones al modelo MGA | 30 de 30 |
  | Cambios al modelo mezclados con preguntas | 21 de 24 |
  | Carta con diez condiciones | 30 de 30 |
  | Nueve correcciones a una ficha y pasarla a PDF | 27 de 30 |
  | Ocho preguntas de cifras | 24 de 24 |

  Los 3 del pedido mezclado son el costo anual de operación: Hugo no encontró la cifra, no la inventó y lo
  dijo las tres veces. Los otros 3 son fallos de la ficha, y una lista de pendientes no los evita: cambió
  dos cantidades pedidas por las del alcance vigente (lo avisó), dejó una mención al contribuyente y dijo
  que la había quitado, y entregó también el Word cuando solo pidieron PDF. Se reconsidera si en las
  trazas de producción aparecen puntos saltados. Es un solo expediente y son pedidos inventados.

## Errores reales de producción

Las trazas del 10 al 30 de diciembre de 2026 mostraron qué corrige el equipo en los documentos: condiciones que Hugo pone
por su cuenta y notas internas en lo que va para afuera. Ya se hizo:

- **Errores plantados**: `test/errores-plantados.test.ts` dice cuáles detecta el código y cuáles se escapan.
- **[Lo que propone Hugo](../producto/documentos-de-hugo.md#lo-que-propone-hugo)** se le muestra al equipo.
- **Avisos** por nombrar archivos de trabajo y dejar datos sin cerrar.

En 27 pedidos de carta o solicitud, las condiciones con cifra que nadie pidió bajaron de 27 a 5, y las 5 las ve el equipo.
Las cifras y sus límites están en [Medir a Hugo](../operaciones/eval-chat.md#condiciones-que-hugo-agrega). Queda abierto:

- **LaTeX y Excel.** La lista de lo propuesto no sale en ninguno de los dos, y los avisos nuevos no aplican en LaTeX.
- **Condiciones sin cifra.** Hugo a veces no las declara, y el código no puede notarlo.
- **La carpeta Certificados.** Al pedir una solicitud con las condiciones ya dadas, a veces manda a la carpeta en vez de
  entregar la carta: 4 de 15 corridas antes y 5 de 10 ahora. Hay que mirar en producción si aumentó.
- **Fichas muy largas.** El equipo pidió acortar una tres veces seguidas. No se ha trabajado.

## Lo que falta, en orden

Nada de esto está aprobado todavía.

1. **Corregir una propuesta de alcance sin confirmar.** Hoy se confirma y se pide otro cambio, o se descarta. Le pasó
   al equipo el [29 de diciembre](../incidentes/2026-12-correcciones-solo-en-la-tarjeta.md#lo-que-queda-abierto) y
   volvió a salir al medir. Tampoco viene del harness.
2. **Código que llama herramientas**, para hacer varias consultas en un solo paso.
3. **Lo que un documento dice de una cifra.** El 30 de diciembre de 2026 se cotejaron cinco documentos ya entregados en
   producción contra su expediente. Las cifras están bien: las áreas, las sedes, la matrícula y los once precios de una
   ficha son los de la fuente, y las sumas y los productos dan. Buscar cada cifra en su fuente no habría encontrado ninguno
   de los fallos, así que no se hace. Lo que falló:
   - Una lista resumida omitió un grupo de la fuente, un taller no habilitado, y el texto siguiente dice que «el resto»
     no tiene restricción.
   - Un plazo de 14 meses que arranca a mitad de mes termina dos semanas antes en el cronograma. Corregido el mismo día con
     una regla de plazos en `REGLAS_DOCUMENTOS`.
   - Una actividad con plazo legal desde la fiducia quedó seis meses después de ella, al correr todo en bloque. Desde el
     31 de diciembre de 2026 Hugo tiene la regla de avisar las fechas que chocan con un plazo. Al correr ese cronograma,
     avisó en 9 de 9 ([Cronogramas que ya existen](../operaciones/eval-chat.md#cronogramas-que-ya-existen)).
   - Hugo avisó en el chat de una contradicción entre el texto y la tabla, y el documento se quedó con ella.
   - Un precio techo es el mayor de dos proveedores, sin decirlo. El simulador del equipo usa el menor.

   Se midió pedirle que relea la fuente antes de contestar, y se descartó: casi nunca la vuelve a abrir y no baja los
   errores. La lista incompleta no se repitió con un expediente inventado, así que sigue sin arreglo probado. Los números
   están en [Plazos y relectura](../operaciones/eval-chat.md#plazos-y-relectura).
4. **Corregir antes de contestar** cuando Hugo cita un documento que no abrió. Hoy sale un aviso: 4 de 96 respuestas en
   producción.
5. **Pedidos que se cortan por el máximo de largo.** Al medir los plazos, 7 de 52 pedidos de un cronograma en Excel o de una
   solicitud de cotización terminaron sin archivo, con esfuerzo Bajo. Hecho el 31 de diciembre de 2026 para los hilos del
   proyecto: Hugo gastaba el tope ubicando a mano las semanas del cronograma. Ahora las decide el código, y un turno
   cortado se retoma una vez. Los números están en [Pedidos que se cortan](../operaciones/eval-chat.md#pedidos-que-se-cortan).
   En el chat de inicio sigue el aviso, sin retomar.
6. **Comprobar las barras de un cronograma en el código.** Al correr el cronograma del 30 de diciembre, la barra de la
   gerencia quedó corta en 4 de 9, y en una de ellas la respuesta decía la fecha correcta. Se probaron tres redacciones de
   la regla y ninguna lo resolvió. Hecho el 31 de diciembre de 2026: el código compara el Excel con su original y con las
   fechas, y no lo entrega si no cuadra. En 10 de 10 la barra llegó a su fecha. Los números están en
   [Cronogramas que ya existen](../operaciones/eval-chat.md#cronogramas-que-ya-existen).
7. **Respuestas que salen solo con el enlace del archivo.** Pasó una vez al medir, con una redacción que no quedó, cuando
   Hugo gastó sus 16 pasos. Si termina sin texto se le pide la respuesta, pero si esa también llega vacía nadie lo nota:
   `src/features/agentes/server/conversar-fase.ts` agrega los enlaces antes de revisar que haya texto.

## Por comprobar

- **Otro expediente real.** El 30 de diciembre de 2026 se midió con uno inventado de acueductos veredales en
  Cauca, porque en local solo hay uno real: seis archivos chicos y limpios, doce casos, tres veces cada uno,
  con DeepSeek 1214. Las 27 respuestas de cifras y datos salieron bien, también los 27 cambios al modelo MGA,
  las tres fichas corregidas y las tres cartas. Falta uno real, con cientos de archivos y escaneados.

- **Hugo en producción.** Lo de este plan se midió en local, con el mismo modelo. Falta verlo en los chats del equipo.

La medición con el expediente inventado dejó dos fallos, corregidos y medidos el mismo día con el mismo expediente:

1. **Las hojas de Excel con dos columnas no se leían como tabla.** `encabezadosDelLibro` pedía tres textos en el
   encabezado, y `leerTablasExpediente` y `cruzarTablasExpediente` tampoco las encontraban. Ahora una hoja que no
   pasa de dos columnas se lee como listado. En las dos preguntas que cruzan esas hojas, los rechazos bajaron de
   12 en 73 llamadas a 0 en 61, y los pasos de 5,5 a 4. Las respuestas ya eran correctas y lo siguen siendo.
2. **Hugo proponía un alcance que nadie pidió.** Al corregir las cifras de una ficha, en un proyecto sin alcance
   definido, propuso o intentó proponer el alcance en 2 de 13 corridas, con un motivo que el equipo no dijo. La
   regla de `ALCANCE SIN DEFINIR` lo empujaba: ahora distingue decir qué cubre el proyecto de dar una cifra para
   un documento. Después, 0 de 44. Cuando el equipo sí define el alcance, lo propuso en 8 de 8 corridas.

También se repitió el caso de corregir sedes antes de rehacer la idea (`ideacion-alcance-risaralda.json`), ocho veces
con cada versión. Propuso el alcance en 8 de 8 con las dos. La tarjeta salió en 8 con la anterior y en 7 con la nueva:
la que falta se enredó tratando de corregir una propuesta sin confirmar, algo que todavía no se puede.

En las 20 preguntas de Risaralda no se vio que algo empeorara. `quinchia-sedes` falla a veces (cuenta 84 sedes
y no 85) con el código anterior y con el nuevo.

Ya se revisó que el fallo de los `null` no dañó datos en producción. El 30 de diciembre de 2026 había un
solo modelo MGA, en su versión 1, y ningún mensaje de Hugo lo había cambiado.
