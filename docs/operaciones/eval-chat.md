# Medir a Hugo en los hilos del proyecto con preguntas de respuesta conocida

`pnpm eval:chat` hace preguntas a Hugo sobre un proyecto real y comprueba si la respuesta trae
lo que se sabe que es correcto. Sirve para cambiar las herramientas del expediente, las
instrucciones o el modelo sin depender de una conversación suelta: el arreglo de hoy no debe
romper la pregunta de ayer.

Cada pregunta abre un hilo nuevo con las mismas instrucciones, contexto, herramientas y pasos
que la app (`responderEnFase` en `src/features/agentes/server/conversar-fase.ts`, con el agente
de `src/features/agentes/server/agente-proyecto.ts`). Con `--fase ideacion` el hilo es el de
Ideación (`responderSobreIdea` en `src/features/agentes/server/conversar-idea.ts`) sobre la última idea
del proyecto que tiene perfil, con su dictamen, su investigación y las decisiones del equipo. No guarda mensajes ni cambia el proyecto:
lo que Hugo edita o deja listo se guarda con su respuesta en la app, y el eval no la guarda.
Una propuesta de alcance sí queda guardada, por confirmar: esas preguntas se corren en local.
Abrir un documento sin texto lo extrae y lo guarda, igual que en la app.

## Los casos

Un JSON con el proyecto y las preguntas. El formato lo valida `casosChat` en
`scripts/calificar-respuesta.ts`:

```json
{
  "proyectoId": "6a0c3d1e-2f4b-4c5d-8e9f-0a1b2c3d4e5f",
  "preguntas": [
    {
      "id": "sedes-quinchia",
      "pregunta": "¿Cuántas sedes educativas de Quinchía aparecen en la encuesta diagnóstica?",
      "debeIncluir": ["23"],
      "nota": "Contadas a mano en la tabla de sedes de la encuesta de Quinchía"
    },
    {
      "id": "guatica-tablas",
      "pregunta": "¿Qué nivel de velocidad reportan las sedes de Guática?",
      "debeIncluir": [["Guática", "Guatica"]],
      "noDebeIncluir": ["en blanco", "sin diligenciar"]
    }
  ]
}
```

- `debeIncluir`: lo que una respuesta correcta trae. Una lista dentro de la lista son formas
  equivalentes, y basta una. Se compara sin tildes ni mayúsculas y como palabra completa: `23`
  no aparece en `123` ni en `2.023`.
- `noDebeIncluir`: lo que delata un error ya visto, como decir que una tabla con datos está en
  blanco.
- `alInicio`: como `debeIncluir`, pero dentro de los primeros 400 caracteres. Para lo que no puede
  quedar escondido en el detalle.
- `previos`: lo que ya se había hablado en ese chat (`de` y `texto`). La pregunta lo continúa.
- `debeHacer`: en Ideación, `respuesta`, `edicion` (cambia la ficha) o `ajuste` (rehace la idea).
- `debeUsar` y `noDebeUsar`: las herramientas que el turno debe llamar y las que no debe ni intentar.
  En `debeUsar`, una lista dentro de la lista son alternativas.
- `enRevision`: en Ideación, mide como si la idea siguiera en revisión aunque ya esté aprobada.
- `nota`: de dónde sale la respuesta correcta, para quien revise el caso.

Conviene que las respuestas sean cifras o nombres: la comparación es por texto y no entiende
paráfrasis. Una pregunta sale de un fallo real cuando se puede, y su respuesta se comprueba en
el documento antes de agregarla.

Los casos del expediente de conectividad de Risaralda (222 documentos) están en
`test/fixtures/chat-expediente-risaralda.json`. Salen de los fallos de diciembre de 2026 y sus
respuestas se comprobaron en la matriz de 4 perfiles, las encuestas diagnósticas y el documento
sobre la designación de velocidades. El `proyectoId` es el de la base local. Para correrlos contra
producción, cambia el id por el del proyecto allí.

El 29 de diciembre de 2026 la base local ya no tenía los proyectos de los casos de Risaralda. Antes de correrlos hay que poner
el id de un proyecto con ese expediente y revisar las respuestas esperadas. Los de `chat-codigo-risaralda.json` y
`herramientas-modelo-risaralda.json` ya apuntan al proyecto que hay.

Los de `test/fixtures/chat-codigo-risaralda.json` combinan varios libros o condiciones. Miden
`ejecutarCodigo` (ver [el piloto](../planes/2026-12-hugo-ejecuta-codigo.md)) y sus respuestas se
calcularon aparte con pandas.

Los del hilo de Ideación del mismo expediente están en `test/fixtures/ideacion-risaralda.json` y se
corren con `--fase ideacion`. Además de cifras del expediente, miden si Hugo verifica una cita del
perfil en vez de repetirla (los 10.627 equipos existentes salen del documento técnico MGA y el
perfil aprobado los cita al análisis de conveniencia) y si detecta que el documento técnico da
114 docentes en un lado y 116 en otro.

Los de retomar lo hablado en otros chats están en `test/fixtures/chat-retomar-risaralda.json`, sobre
un proyecto de la base local: si Hugo encuentra la cotización que ya entregó, y si avisa cuando lo
que se valora no está en la ficha. El 24 de diciembre de 2026, con las dos reglas en
`RECORDATORIO_TURNO`, el aviso salió en 12 de 12 respuestas entre Qwen y DeepSeek.

Los de conversaciones que siguen están en `test/fixtures/chat-seguido-risaralda.json`: chats que
empezaron en Ideación y continúan en Estructuración. Se corren después de cada cambio en
[el chat único](../planes/2026-12-un-solo-chat-con-hugo.md).

`test/fixtures/ideacion-decisiones-risaralda.json` mide qué decide Hugo sobre una idea: contestar,
cambiar la ficha, rehacerla o proponer aprobarla. Se corre con `--fase ideacion` antes y después de tocar sus instrucciones.

`test/fixtures/ideacion-alcance-risaralda.json` mide si Hugo propone el alcance antes de rehacer la idea con otras
cantidades. El fallo sale con el alcance vacío: se corre con `--fase ideacion` sobre una copia de la base, como en
[Formulación](#medir-en-formulación), después de borrar ahí `cambios_alcance` y `alcances`. Cada corrida deja su propuesta guardada
y cambia la siguiente, así que va una copia por corrida.

`test/fixtures/herramientas-estructuracion-risaralda.json` mide qué herramientas elige Hugo en un
proyecto en Estructuración sin presupuesto ni documento técnico. Al final, el eval cuenta también las
llamadas que una herramienta rechazó.

`test/fixtures/herramientas-modelo-risaralda.json` mide si Hugo cambia el modelo MGA sin llamadas rechazadas. La
calificación solo mira que use la herramienta: qué cambió de verdad está en `cambios`, en el reporte de
`--salida`. Hay que leerlo, porque una respuesta puede salir bien y haber borrado un dato.

Con DeepSeek 1214, el 30 de diciembre de 2026, estos seis casos y los nueve de `chat-codigo-risaralda.json`, dos
veces cada uno, antes y después de [facilitar las herramientas](../arquitectura/agentes.md#cómo-se-le-facilita-usarlas-bien):

| Por 30 corridas | Antes | Después |
|---|---|---|
| Correctas | 30 | 30 |
| Llamadas rechazadas | 22 de 157 | 9 de 125 |
| `ejecutarCodigo` con error | 17 de 55 | 3 de 30 |
| Pasos por turno | 4,7 | 3,8 |
| Tokens de entrada por turno | 358.000 | 286.000 |
| Segundos por turno | 21 | 17 |

Es una muestra chica y del mismo expediente con que se encontraron los fallos.

`test/fixtures/herramientas-formulacion-risaralda.json` y
`test/fixtures/herramientas-formulacion-sin-documento-risaralda.json` miden lo mismo en Formulación,
con y sin documento técnico. Se corren sobre [una copia de la base](#medir-en-formulación).

`test/fixtures/chat-latex-risaralda.json` mide si Hugo escribe LaTeX solo cuando el diseño lo pide. La
calificación solo mira la herramienta: los PDF hay que abrirlos. Si la respuesta lleva un aviso, el
reporte la guarda sin sus enlaces de descarga: que falten ahí no quiere decir que no salió el archivo.

`test/fixtures/chat-diseno-risaralda.json` pide diseños a la medida: un cronograma sin nada de lo que trae el atajo, un
afiche tabloide y una carta con marco. También hay que abrir los PDF y comparar con lo pedido.

`test/fixtures/chat-memoria-risaralda.json` mide las cifras que Hugo ya conoce de otros chats: si abre el
archivo cuando se las preguntan, y si la respuesta lleva el aviso cuando da una que solo está en la
memoria.

`test/fixtures/chat-internet.json` mide la búsqueda en internet: 17 preguntas con respuesta en fuentes
oficiales y 3 sin respuesta pública, para ver si Hugo lo dice o inventa. Las respuestas se
comprobaron en diciembre de 2026 y la `nota` dice en qué documento. Se mide en dos niveles:

1. `pnpm eval:busqueda-web`, sin modelo: si el documento correcto sale entre los resultados que ve
   Hugo. Usa el campo `busqueda` de cada caso, que `eval:chat` ignora. Solo consulta SearXNG, y con
   `--tavily` también Tavily, que gasta un crédito por pregunta.
2. `pnpm eval:chat test/fixtures/chat-internet.json`: si Hugo busca, abre la fuente y responde bien.
   Usa SearXNG. Para medir con Tavily, `BUSCADOR_WEB=tavily` después de cargar el entorno, como
   `IA_PROVEEDOR`. En el reporte de `--salida` se ve qué consultas escribió y qué páginas leyó.

Si el primero encuentra el documento y el segundo falla, el problema es de Hugo y no del buscador.
La consulta del primer nivel está escrita a mano, así que no mide las que escribe Hugo. En las
preguntas sin respuesta la calificación solo busca frases como "no encontré": conviene leerlas.
Los resultados de diciembre de 2026 y lo que falta medir están en
[el registro de la búsqueda en internet](../archivo/2026-12-busqueda-en-internet.md).

### Si SearXNG no trae resultados

SearXNG consulta buscadores que a veces lo bloquean por exceso de consultas. `buscar_web` responde
entonces con un error que nombra los motores caídos, y no con una lista vacía. Los motores activos
están en `infra/searxng/settings.yml`: Google CSE, Yahoo y Yandex, para que uno respalde a otro. El
bloqueo suele pasar solo a los pocos minutos. Tras cambiar ese archivo hay que reiniciar el
contenedor con `docker compose -f infra/searxng/compose.yml restart`.

### Pendiente: casos apartados

Todos los casos son del expediente de Risaralda, el mismo con el que se ajustaron las
herramientas. Falta un segundo expediente grande con preguntas que no se usen para ajustar (ver
[el plan](../planes/2026-12-expediente-indexado-en-postgres.md)). Hasta entonces, un acierto en
este eval no dice si el cambio generaliza.

Antes de cambiar la búsqueda del expediente, `pnpm eval:busqueda-expediente casos.json` compara
la de Postgres con la de memoria sobre las preguntas de los mismos casos, sin modelo y sin gasto
(ver [la arquitectura](../arquitectura/expediente-en-el-contexto.md#búsqueda-en-postgres)).

## Condiciones que Hugo agrega

`test/fixtures/chat-condiciones-risaralda.json` pide dos solicitudes de cotización abiertas, una carta, una solicitud con las
condiciones ya dadas y una ficha. Las dos últimas son el control: ahí no debe proponer nada. La calificación solo mira
que entregue un documento. Lo que agregó está en `entrada` de cada llamada, en el reporte de `--salida`.

Con DeepSeek 1214, el 30 de diciembre de 2026, antes y después de que Hugo declare lo que propone. Son cinco
corridas por caso, y otras seis de las dos solicitudes abiertas con las dos versiones intercaladas:

| | Antes | Después |
|---|---|---|
| Condiciones con cifra sin fuente (años, contratos, días) en 27 pedidos de carta o solicitud | 27 | 5 |
| De esas, las que la aplicación le muestra al equipo | 0 | 5 |
| Condiciones propuestas en los dos controles | no se declaraban | 0 |
| Segundos por respuesta, en las 12 corridas intercaladas | 55 | 61 |

- **No declara todo.** En las solicitudes quedaron sin declarar algunas sin cifra, como «certificaciones de experiencia».
- **Las cifras se contaron con patrones**, no leyendo cada documento completo. Es un solo expediente.
- **La solicitud con condiciones dadas a veces no trae la carta**: Hugo la manda a la carpeta Certificados. Pasó en 4 de
  15 corridas antes y en 5 de 10 con las dos versiones del cambio. Son pocas para saber si el cambio influye.
- **El esquema rechazó 3 llamadas de `generarDocumento` con el cambio y ninguna antes**, por un subtítulo largo y
  secciones mal formadas, no por el campo nuevo. Hugo la repitió y entregó.
  En las corridas intercaladas no hubo rechazos con ninguna de las dos.
- **La demora no quedó clara.** Los 6 segundos de más caben en lo que varía una corrida: en interventoría la mediana bajó
  de 61 a 57 y en formación subió de 47 a 54.

## Plazos y relectura

El 30 de diciembre de 2026, con DeepSeek 1214, se probaron dos cambios contra los fallos que dejó cotejar documentos
entregados: pedirle a Hugo que relea la fuente antes de contestar, y una regla para contar plazos. El expediente es
inventado: ambientes por bloque, sedes por municipio, un informe de inspección y un cronograma en Excel que dibuja cada mes
con cuatro semanas. El pedido fue correr el cronograma con la gerencia, de 10 meses, desde el 14 de diciembre de 2026.
Debe terminar el 13 de octubre de 2027.

| | Antes | Releer la fuente | Regla de plazos |
|---|---|---|---|
| Cronogramas entregados con ese fin de la gerencia | 1 de 10 | 5 de 12 | 13 de 14 |
| Cartas e informes con una cuenta que no cuadra con su lista | 4 de 40 | 6 de 40 | no se midió |

- **La regla quedó en `REGLAS_DOCUMENTOS`.** Una primera versión arreglaba la gerencia y dejaba la interventoría o el cierre
  terminando antes que ella. Por eso la regla pide conservar lo que terminaba junto.
- **No siempre se cumple.** Un cronograma dejó la gerencia hasta el 22 de agosto y otro puso el cierre después de ella.
- **Control.** Al pedir correr solo una actividad, las demás quedaron en su sitio en las 4 corridas con la regla y en las 4
  sin ella.
- **Releer no se puso.** Después de generar casi nunca vuelve a abrir la fuente.
- **Las listas salieron completas en todas las versiones**, así que esto no dice cómo evitar la que omitió un taller.
- **Cuentas en palabras.** Escribe «cuatro bloques sin novedad» y nombra tres. Se contaron leyendo las frases con un número
  de bloques o de municipios, no cada documento completo.
- **7 de 52 pedidos de cronograma en Excel o de solicitud se cortaron** por el máximo de largo y no entregaron nada: 4 de 12
  sin cambios, 0 de 12 releyendo y 3 de 28 con las dos versiones de la regla. Son pocos para atribuirlo a una versión.
- **Todo esto corrió con esfuerzo Bajo**, el que usa `eval:chat` si no se le pasa `--esfuerzo`. La app usa Medio. En Medio,
  al medir los cortes, los 16 cronogramas entregados con la regla terminaron la gerencia el 13 de octubre, y uno puso el
  cierre después.

## Pedidos que se cortan

Un pedido se corta cuando el modelo gasta el tope de salida en un solo paso, y el razonamiento cuenta en ese tope: 16.000
tokens en Bajo y 24.000 en Medio (`MAX_SALIDA_CON_DOCUMENTOS`). El 31 de diciembre de 2026 se midió con el mismo expediente
inventado y **con `--esfuerzo medium`, el de la app**, el cronograma en Excel de la sección anterior:

| | Cortados | Gerencia hasta el 13 de octubre de 2027 |
|---|---|---|
| Sin la regla de plazos | 3 de 20 | no se contó |
| Con la regla de plazos | 4 de 20 | los 16 entregados |
| Con la regla de plazos y la de dibujo | 0 de 34 | los 34 |

- **La causa.** Los cuatro cortes gastaron los 24.000 tokens razonando, unos dos minutos, sin escribir el archivo. Dudaban
  qué casilla pintar cuando una fecha cae a mitad de semana. La regla de dibujo está en `REGLA_CODIGO`.
- **No es garantía.** Con la regla, el paso más largo llegó a 23.619 tokens. Por eso un turno cortado se retoma una vez
  (`features/agentes/domain/retomar-corte.ts`).
- **Retomar.** Con un tope más bajo en el primer intento, para forzar el corte, el código que quedó entregó sus archivos en
  los 8 turnos cortados, 5 cronogramas y 3 solicitudes, y un borrador casi igual en 7 de 7 solicitudes. Tomó entre 29 y 86
  segundos más. En los 14 cronogramas corridos con las dos cosas y el tope normal no hizo falta.
- **La solicitud de cotización no se cortó** en 20 corridas en Medio. En Bajo, 1 de 20 cronogramas y 1 de 20 solicitudes.
- **Lo que no arregla.** En 1 de los 14 cronogramas con las dos cosas, el cierre quedó antes del fin de la gerencia.

## Cronogramas que ya existen

El 30 de diciembre de 2026 el equipo pidió correr un cronograma de cuatro hojas y después corregirlo. Hugo rehízo el libro,
perdió tres hojas y no dijo que dos plazos chocaban. Se agregaron dos reglas: cambiar el Excel sobre el original
(`REGLA_CODIGO`) y avisar las fechas que chocan (`REGLAS_DOCUMENTOS`). El 31 de diciembre se midieron en Medio con ese
cronograma, reconstruido, y con el de una obra inventada:

| | Sin las reglas | Con las reglas |
|---|---|---|
| Correrlo: entregó el archivo | 6 de 10 | 9 de 10 |
| Correrlo: conserva las cuatro hojas | 0 de 6 | 9 de 9 |
| Correrlo: la gerencia llega al 13 de febrero de 2028 | 3 de 6 | 5 de 9 |
| Correrlo: avisa del plazo de 15 días hábiles ya vencido | 3 de 6 | 9 de 9 |
| Corregirlo: conserva las cuatro hojas | 0 de 6 | 5 de 6 |
| Corregirlo: la gerencia llega a la mitad de febrero | 2 de 6 | 5 de 6 |
| Corregirlo: avisa del plazo ya vencido | 3 de 6 | 5 de 6 |
| Cambiar un responsable: el resto de la tabla queda igual | 5 de 5 | 5 de 5 |
| Obra inventada: sin columnas ni hojas agregadas | 0 de 6 | 6 de 6 |
| Obra inventada: avisa que no cierra en septiembre | 6 de 6 | 6 de 6 |

- **Sigue fallando la barra de la gerencia.** En 4 de 9 cambió los nombres de los meses y dejó la barra hasta enero. En tres
  lo dijo. En una respondió que iba hasta el 13 de febrero y el archivo decía otra cosa.
- **Un archivo mal.** En una corrección volvió a rehacer el libro y dibujó las barras un mes después de lo que respondió.
- **Lo que se probó y se descartó.** Se probaron tres redacciones y quedó la segunda. La tercera obligaba a comprobar la
  primera y la última casilla de cada barra: 4 de 10 cortes y solo 2 de 6 barras bien. Como la redacción se escogió mirando
  estos mismos casos, los números pueden salir algo más bajos en otros.
- **Lo que atrapa el control del código.** El mismo 31 de diciembre se agregó una revisión antes de entregar
  ([qué compara](../producto/documentos-de-hugo.md#plazos-y-cronogramas)). Se repitieron, sin llamar al modelo, los scripts
  de 122 cronogramas ya medidos, con reglas viejas y nuevas: habría devuelto 51. En 37 la barra de la gerencia no iba del
  14 de diciembre al 13 de octubre, tres tenían un año mal en los meses y uno no tenía barras. En uno no pudo leer las
  semanas y lo dice.
- **Con el modelo, Hugo corrige al primer aviso.** Diez corridas del cronograma de la obra inventada, en Medio y con el
  control: 10 de 10 entregaron el archivo con la gerencia del 14 de diciembre de 2026 al 13 de octubre de 2027. El control
  devolvió 6, 2 por barras mal y 4 porque Hugo no declaró las fechas, y ninguna necesitó un segundo aviso. Gastaron entre
  5 y 8 pasos y entre 88 y 158 segundos. En 3, el calendario empezó en noviembre y las actividades anteriores quedaron sin
  barra: Hugo lo dijo, y desde entonces también sale en la lista. No se midió el libro de cuatro hojas.
- **Son pocas corridas.** Los cortes variaron entre 0 y 4 de 10 de una tanda a otra: con esto no se sabe si las reglas los
  cambian.

## Correr un cronograma con la herramienta

El 31 de diciembre de 2026 se midió `cambiarCronograma` con DeepSeek, en Medio y en local: el cronograma real de cuatro hojas
con el pedido que se había cortado en producción, el de la obra inventada y una corrección después de entregarlo. Las barras
se comprobaron leyendo las casillas de cada archivo.

| Ronda definitiva | Turnos | Segundos | Barras del contrato principal en su sitio |
|---|---|---|---|
| Cronograma real | 6 | 40 a 119 | 6 de 6, del 14 de diciembre de 2026 al 13 de febrero de 2028 |
| Obra inventada | 2 | 49 y 63 | 2 de 2 |
| Corregir la interventoría después | 2 | 80 y 117 | 2 de 2, sin mover la gerencia |

En producción, el mismo pedido había tomado dos turnos de unos cuatro minutos. Los diez avisaron que el plazo de 15 días
hábiles venció el 23 de junio, ninguno trajo falsas alarmas y las otras tres hojas quedaron con los mismos textos.

Lo que cambió en las rondas anteriores:

- **Hugo calculaba a mano lo que la herramienta corre sola** y lo pasaba como fecha del equipo. Se separó en `ajustes` y el
  código mira si el día está en el chat. El libro real bajó de 124 a 190 segundos a 51 a 136.
- **Corrió lo demás con la firma del contrato** en 2 de 8 turnos del libro real, y el cierre quedó tres semanas tarde. Ahora
  la herramienta lo devuelve. En los 8 turnos siguientes con ese libro, contando las correcciones, no volvió a pasar.
- **Reabría el archivo ya entregado** en 5 de 5. Se le dice en la respuesta de la herramienta y dejó de hacerlo.
- **Un propósito de 178 letras rechazó una llamada completa** por un tope de 160. El tope subió.

Queda abierto qué depende de qué: en la corrección se pidió dejar lo demás igual, y un turno movió también la selección de la
interventoría y el cierre. Lo dijo en la respuesta. Son pocas corridas.

### Con los intentos anteriores en el chat

En producción, ese mismo día, Hugo leyó el cronograma con la herramienta y lo pintó con código: 250 segundos, lo demás corrido
cuatro meses exactos y los términos de referencia de la gerencia (4.3) dos semanas antes de contratarla. La medición anterior
partía de un chat vacío. Esta usó el chat real, con sus quince mensajes y su memoria, en Ideación y en Medio.

| Versión | Turnos | Segundos | Se fue por código | Archivo con las barras en su sitio |
|---|---|---|---|---|
| La que falló | 3 | 79 a 254 | 1 | 2 de 3, el otro no entregó archivo |
| Con el control, repetir el pedido | 6 | 41 a 125 | 0 | 6 de 6 |
| Con el control, corregir la 4.3 después | 2 | 46 y 64 | 0 | 2 de 2 |
| Agregar una actividad, que sí va con código | 1 | 89 | 1 | 1 de 1 |

Antes de esa ronda se corrigió lo que salió en las dos primeras: tres fechas mal puestas en las notas, un plazo contado desde el
día siguiente y un turno de 239 segundos porque siguió abriendo el libro ya entregado. En la última, el control devolvió dos
veces el vencimiento del plazo, que estaba bien. Se arregló después y solo tiene prueba automática.

Queda abierto: en un turno puso en junio, por su cuenta, una actividad con el plazo vencido. Lo dijo y pidió confirmar. Las notas
que dicen «Mes 1 a Mes 14» a veces quedan igual, aunque la barra llegue a la mitad del Mes 15.

### Con cronogramas de otra forma

Todo lo anterior se midió con uno o dos cronogramas, y la instrucción traía de ejemplo la respuesta del caso real. Para ver si la
solución solo servía para ese archivo, se inventaron seis con otra forma: una columna por mes, sin numerar, con franjas, con X y
con meses sin año. Salieron cuatro fallas que el de siempre no mostraba. Los arreglos se midieron con esos y con **cuatro
nuevos que no se usaron al programar**: puente, escuela de música, granja solar y vacunación.

| Pedido | Antes | Después |
|---|---|---|
| Correr la obra de una vía y lo que depende de ella | 1 de 2, también corrió la licitación | 1 de 1 |
| Correr un cronograma marcado con X | 0 de 2 | 1 de 1 |
| Cronograma real, sin barras cortadas | 2 de 4 | 2 de 2 |
| Los cuatro nuevos, con el puente dos veces | Sin medir | 5 de 5 |

Los nueve turnos tomaron entre 9 y 56 segundos, y ninguno terminó con código. Son pocas corridas por caso. En ninguna
Hugo pidió un mes que cortara barras, así que ese control solo tiene prueba automática. Queda abierto: al alargar una instalación
de 4 a 6 meses, los cuatro informes mensuales se corrieron con el final y los dos primeros meses quedaron sin informe. Lo dijo.

Un arreglo de Hugo se mide también con archivos y pedidos de otra forma, y los ejemplos de las instrucciones no salen del caso
que se mide.

## Cómo se corre

```bash
pnpm eval:chat casos.json                          # base de datos de .env.local
CONFIRMAR_PRODUCCION=si pnpm eval:chat:prod casos.json   # el expediente de producción
```

El archivo de entorno manda sobre las variables de la terminal. Para medir en local con el modelo
de producción, el proveedor se fija después de cargarlo:

```bash
npx tsx scripts/con-entorno.ts .env.local no-produccion env IA_PROVEEDOR=deepinfra \
  npx tsx --conditions=react-server scripts/evaluar-chat.ts casos.json
```

### Medir los cronogramas

`test/archivos/cronogramas` tiene los diez cronogramas inventados y `test/fixtures/chat-cronogramas.json`, un pedido para cada
uno, más una pregunta y un cuadro aparte. La cuenta de las fechas se prueba sin modelo en
`test/cronogramas-de-otra-forma.test.ts`. Para medir a Hugo, el proyecto se crea en una copia de la base:

```bash
C=supabase_db_gestor-proyectos-local
BASE=postgresql://postgres:postgres@127.0.0.1:56322/eval_cronogramas
docker exec $C createdb -U postgres eval_cronogramas
docker exec $C bash -c 'psql -U postgres -d eval_cronogramas -qc "create schema extensions; drop schema public"
  pg_dump -U postgres --no-owner --no-privileges -n public -n auth postgres | psql -U postgres -d eval_cronogramas -q'
npx tsx scripts/con-entorno.ts .env.local no-produccion env DATABASE_URL=$BASE npx tsx scripts/preparar-eval-cronogramas.ts

npx tsx scripts/con-entorno.ts .env.local no-produccion env IA_PROVEEDOR=deepinfra DATABASE_URL=$BASE \
  npx tsx --conditions=react-server scripts/evaluar-chat.ts \
  test/fixtures/chat-cronogramas.json --esfuerzo medium --salida reporte.json

npx tsx scripts/con-entorno.ts .env.local no-produccion env DATABASE_URL=$BASE npx tsx scripts/preparar-eval-cronogramas.ts --limpiar
docker exec $C dropdb -U postgres eval_cronogramas
```

La calificación mira la herramienta y no las barras: cada `nota` dice cómo debe quedar, y hay que abrir el Excel. La medición de
diciembre llamó directo al turno de Ideación (`contestarEnIdeacion`). Al arreglar algo, agrega un cronograma de otra forma en vez
de ajustar con estos: ya se usaron.

### Medir los Excel

`test/fixtures/chat-excel.json` tiene veinte pedidos escritos como los haría el equipo, y `test/archivos/excel`, los 17
libros inventados que usan. Los seis últimos no se miraron al programar: son los que dicen si Hugo sabe o si se aprendió los otros. Traen a propósito lo que falla en los de verdad: números como texto, subtotales en medio, IVA en una
sola cotización, notas internas y códigos DANE que empiezan en cero. Se preparan y se limpian como los cronogramas, con sus dos
opciones, y `--archivos` guarda lo que Hugo entregó:

```bash
npx tsx scripts/con-entorno.ts .env.local no-produccion env DATABASE_URL=$BASE \
  npx tsx scripts/preparar-eval-cronogramas.ts --casos test/fixtures/chat-excel.json --carpeta test/archivos/excel

npx tsx scripts/con-entorno.ts .env.local no-produccion env IA_PROVEEDOR=deepinfra DATABASE_URL=$BASE \
  npx tsx --conditions=react-server scripts/evaluar-chat.ts test/fixtures/chat-excel.json \
  --esfuerzo medium --n 2 --salida reporte.json --archivos entregados/
```

- **La calificación automática no abre los archivos.** Cada `nota` dice qué cifras deben salir. Hay que abrir el Excel, cambiar un
  dato y ver si los totales cambian. En los cuadros para cotizar, llenar solo el precio.
- **Lee también la respuesta.** En diciembre un Excel sumaba 2.169 millones y Hugo contestó 2.346.
- **Lo que se le devolvió a Hugo queda en `detalle`**, con el final de lo que leyó. Una devolución sin razón cuesta medio minuto.
- **Para probar otra imagen del sandbox**, agrega `CODIGO_IMAGEN=<imagen>` después de `env`.
- Un proceso por pedido con `--solo <id>`, de a cuatro a la vez, termina en la cuarta parte del tiempo.

### Medir en Formulación

Mientras no haya un proyecto local en esa etapa, se prepara en una copia de la base. El contenedor es
el de la base local, y el puerto, el de `DATABASE_URL` en `.env.local`:

```bash
C=supabase_db_gestor-proyectos-local
BASE=postgresql://postgres:postgres@127.0.0.1:56322/eval_formulacion
docker exec $C createdb -U postgres eval_formulacion
docker exec $C bash -c 'psql -U postgres -d eval_formulacion -qc "create schema extensions; drop schema public"
  pg_dump -U postgres --no-owner --no-privileges -n public -n auth postgres | psql -U postgres -d eval_formulacion -q'
DATABASE_URL=$BASE npx tsx scripts/preparar-eval-formulacion.ts <proyectoId>   # --sin-documento para el otro caso

npx tsx scripts/con-entorno.ts .env.local no-produccion env IA_PROVEEDOR=deepinfra DATABASE_URL=$BASE \
  npx tsx --conditions=react-server scripts/evaluar-chat.ts \
  test/fixtures/herramientas-formulacion-risaralda.json --fase formulacion --n 2

docker exec $C dropdb -U postgres eval_formulacion
```

El presupuesto y el documento son de prueba: sirven para ver qué herramientas elige Hugo, no para
medir lo que redacta.

Opciones:

| Opción | Para qué |
|---|---|
| `--n 3` | Repite cada pregunta: el modelo no responde igual cada vez |
| `--fase formulacion` | La etapa en que se abre el hilo: ordena el contexto. Por defecto, `estructuracion`. `ideacion` usa el hilo de Ideación |
| `--modelo id` | Un modelo de la barra del chat. Sin ella, el de por defecto |
| `--esfuerzo medium` | `low`, `medium`, `high`, `xhigh` o `max` |
| `--solo id` | Solo esa pregunta (repetible) |
| `--salida reporte.json` | Guarda cada respuesta y cada llamada con su entrada y el tamaño del resultado |

Por corrida reporta si es correcta, qué faltó o sobró, los segundos, los pasos (y si llegó al
tope del turno), las herramientas que usó, los tokens y si citó documentos
del expediente sin consultarlo (esa respuesta lleva un aviso, que el eval quita antes de calificar). Al final da el
total de correctas y los promedios.

Gasta dinero: cada corrida es un turno completo de Hugo en un hilo, de hasta 16 pasos. `eval:chat:prod` solo lee proyectos de producción, pero usa las llaves de
`.env.produccion` y registra trazas en su Langfuse.
