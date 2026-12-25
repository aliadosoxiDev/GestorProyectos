# Criterios por línea de inversión: lo que Hugo aprende de proyectos aprobados y de los evaluadores

La lista de chequeo de la ART no dice todo lo que trae un proyecto que se aprueba. En
infraestructura, por ejemplo, la disposición de residuos de obra casi no se ve en la lista,
pero los proyectos aprobados la incluyen. Hugo lee proyectos aprobados de la biblioteca, saca
de ellos criterios para su línea de inversión y, una vez que el equipo los aprueba, los tiene
en cuenta siempre al trabajar en proyectos de esa línea. No vuelve a leer los proyectos en cada
corrida: usa lo que aprendió.

Desde diciembre de 2026 aprende también de proyectos aprobados que formularon otras firmas y de
las observaciones de los ministerios. Lo pidió Paula: los proyectos de Aliados Oxi ya siguen las
directrices de los formatos, y con proyectos ajenos Hugo contrasta y arma la mejor metodología. Con
las observaciones aprende cómo piensan los evaluadores.

## Qué guarda

Una guía en markdown por cada una de las 14 líneas del Anexo 1 (`criterios_linea`), con las
secciones de `features/criterios/domain/secciones.ts`:

- Requisitos que la lista de chequeo no pide.
- Presupuesto: capítulos, ítems que no faltan y proporciones típicas.
- Cronograma: etapas, orden y duración.
- Errores frecuentes.
- Cómo evalúan los ministerios: qué miran los evaluadores, qué soporte esperan y en qué se fijan
  primero. Sale sobre todo de las observaciones.

Cada viñeta dice de qué documento salió, con el BPIN si lo tiene (`features/criterios/domain/fuente.ts`). La guía guarda también la lista de proyectos de donde
se aprendió (`fuentes`) y una `revision` que sube con cada cambio.

## Cómo aprende

1. En la Biblioteca, un administrador abre un documento de una de estas categorías
   (`CATEGORIAS_DE_APRENDIZAJE`) y pulsa **Aprender de este proyecto** (o **de estas
   observaciones**), eligiendo la línea de inversión:
   - Proyectos de Aliados Oxi: proyectos que formuló y completó la firma.
   - Diagnósticos y ejemplos: encuestas, cuadros de diagnóstico y ejemplos propios.
   - Proyectos aprobados: proyectos viabilizados de otras firmas o entidades. Origen externo.
   - Observaciones de evaluadores: lo que un ministerio o la ART pidió subsanar o soportar en un
     proyecto. Origen externo.

   Los proyectos propios, los aprobados y las observaciones llevan el BPIN y el nombre del proyecto. Hugo los saca del documento al
   clasificarlo (y reutiliza el nombre de un proyecto que ya existe) y el equipo los puede corregir al editarlo. La biblioteca agrupa
   en una subcarpeta los archivos con el mismo proyecto.
2. La función de Inngest `aprender-criterios` (`features/criterios/server/aprender.ts`) le da a
   Hugo el proyecto, las listas de verificación de requisitos habilitantes, la sección del
   Anexo 1 de la línea y los criterios vigentes. Hugo los integra: conserva lo que había, agrega
   lo nuevo y no copia nada propio del proyecto (municipio, cantidades exactas). Con un proyecto
   de otra firma lo contrasta con lo que ya sabe. Con observaciones usa otras instrucciones:
   llena sobre todo "Cómo evalúan los ministerios" y "Errores frecuentes", y generaliza cada
   observación a la línea (descarta las que son propias de ese caso).
3. El resultado queda como propuesta pendiente en `/criterios/<linea>`, con un resumen de qué
   cambió. Si el proyecto no aporta nada nuevo, la propuesta se cierra sola.
4. Un administrador la revisa, la corrige si hace falta y la aprueba o la descarta. Hasta
   entonces ningún agente la ve.

Las propuestas de una misma línea van de a una. Si llega otra mientras hay una pendiente, la
nueva parte de la pendiente y la reemplaza, así que nunca hay que aprobar dos. Si alguien edita
los criterios después de una propuesta, esa propuesta ya no se puede aprobar (pisaría la
edición) y la pantalla ofrece volver a leer el proyecto.

## Lo que escribe el equipo

Un administrador también puede escribir o corregir los criterios a mano en `/criterios/<linea>`, sin leer
un proyecto. Sirve para lo que se decide en una reunión. Valen desde el siguiente mensaje o corrida, sin
deploy, pero no cambian lo que ya está hecho. Los de cada entorno son independientes.

- Cada viñeta dice su fuente: quién lo dijo y cuándo, o «criterio de trabajo del equipo» si nadie de
  la firma lo ha confirmado.
- Si vale para una parte de la línea, la viñeta lo dice («En dotación de mobiliario escolar…»), porque
  llega a todos los proyectos de la línea.
- Una sección vacía se borra: el texto va completo a los agentes.

Así se cargaron en Educación pública los de dotación de mobiliario de la reunión del 21 de diciembre
de 2026: sedes completas, sin mezclar mobiliario viejo y nuevo, solo sedes en funcionamiento, y las de
concepto distinto entre fuentes aparte, por confirmar con la Secretaría de Educación.

## Quién los recibe

Las corridas los leen al empezar, junto con las preferencias del equipo
(`features/criterios/server/contexto.ts`), para la línea de inversión del proyecto:

- Ideación (corrida y hilo).
- Presupuesto y cronograma.
- Formulación (corrida).
- Hilos de Estructuración y Formulación.

El evaluador también los lee, pero solo para avisar: dictamina requisito por requisito contra el
catálogo de la ART, y un criterio aprendido no es un requisito. Si el expediente no muestra algo
de "Requisitos que la lista de chequeo no pide" o cae en un error frecuente, lo pone como riesgo
de severidad media o baja que empieza por "Criterio de la línea:". Nunca cambia un veredicto ni
entra a la carta a la entidad. Los criterios entran a la huella de la evaluación: si el equipo
aprueba criterios nuevos, volver a evaluar tiene algo nuevo que leer.

En ideación el proyecto casi nunca tiene línea de inversión, porque se fija al pasar a
estructuración. Ahí vale la que propone su última idea. Sin ninguna de las dos no recibe criterios,
así que la primera corrida de un proyecto sin línea va sin ellos.

Si el evento a Inngest no sale al pedir el aprendizaje, la propuesta queda como fallida, para
que la línea no se quede bloqueada con una propuesta en curso que nadie va a terminar.

Un administrador puede **detener** la lectura en `/criterios/<linea>` (`detenerLectura`). Corta la
llamada al modelo y no toca los criterios vigentes ni la propuesta pendiente. Una lectura que pasa de
30 minutos se da por perdida (`features/criterios/domain/lectura.ts`): la pantalla deja de mostrarla
en curso y el siguiente pedido la cierra.
