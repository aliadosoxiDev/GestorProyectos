# Criterios por línea de inversión: lo que Hugo aprende de proyectos aprobados

La lista de chequeo de la ART no dice todo lo que trae un proyecto que se aprueba. En
infraestructura, por ejemplo, la disposición de residuos de obra casi no se ve en la lista,
pero los proyectos aprobados la incluyen. Hugo lee proyectos aprobados de la biblioteca, saca
de ellos criterios para su línea de inversión y, una vez que el equipo los aprueba, los tiene
en cuenta siempre al trabajar en proyectos de esa línea. No vuelve a leer los proyectos en cada
corrida: usa lo que aprendió.

## Qué guarda

Una guía en markdown por cada una de las 14 líneas del Anexo 1 (`criterios_linea`), con las
secciones de `features/criterios/secciones.ts`:

- Requisitos que la lista de chequeo no pide.
- Presupuesto: capítulos, ítems que no faltan y proporciones típicas.
- Cronograma: etapas, orden y duración.
- Errores frecuentes.

Cada viñeta dice de qué proyecto salió. La guía guarda también la lista de proyectos de donde
se aprendió (`fuentes`) y una `revision` que sube con cada cambio.

## Cómo aprende

1. En la Biblioteca, un administrador abre un proyecto de ejemplo (categoría Diagnósticos y
   ejemplos) y pulsa **Aprender de este proyecto**, eligiendo la línea de inversión.
2. La función de Inngest `aprender-criterios` (`features/criterios/server/aprender.ts`) le da a
   Hugo el proyecto, las listas de verificación de requisitos habilitantes, la sección del
   Anexo 1 de la línea y los criterios vigentes. Hugo los integra: conserva lo que había, agrega
   lo nuevo y no copia nada propio del proyecto (municipio, cantidades exactas).
3. El resultado queda como propuesta pendiente en `/criterios/<linea>`, con un resumen de qué
   cambió. Si el proyecto no aporta nada nuevo, la propuesta se cierra sola.
4. Un administrador la revisa, la corrige si hace falta y la aprueba o la descarta. Hasta
   entonces ningún agente la ve.

Las propuestas de una misma línea van de a una. Si llega otra mientras hay una pendiente, la
nueva parte de la pendiente y la reemplaza, así que nunca hay que aprobar dos. Si alguien edita
los criterios después de una propuesta, esa propuesta ya no se puede aprobar (pisaría la
edición) y la pantalla ofrece volver a leer el proyecto.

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

Un proyecto sin línea de inversión no recibe criterios.

Si el evento a Inngest no sale al pedir el aprendizaje, la propuesta queda como fallida, para
que la línea no se quede bloqueada con una propuesta en curso que nadie va a terminar.
