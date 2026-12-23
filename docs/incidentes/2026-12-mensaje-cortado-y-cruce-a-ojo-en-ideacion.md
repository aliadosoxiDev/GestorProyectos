# En el chat de Ideación, Hugo dijo que un correo llegó cortado, pidió subir un archivo que venía de Drive y dio mal un cruce de sedes

**Fecha:** 2026-12-22
**Entorno:** producción (Vercel, Inngest Cloud, DeepSeek V4.1 Flash en DeepInfra, Langfuse Cloud)
**Impacto:** una persona, un proyecto de 170 documentos y seis turnos. Tuvo que pegar dos veces el
mismo correo, un archivo quedó duplicado y las cifras de sedes excluidas no servían para idear.

## Síntoma

Con la carpeta de Drive recién vinculada, la persona detuvo una ideación, pegó un correo sobre una
donación de mobiliario y pidió revisar un archivo de la carpeta. Hugo contestó que "el correo llegó
cortado", aunque estaba completo, y que el archivo no estaba en el expediente. Después contó las
sedes que quedaban por fuera de la donación y avisó que una no aparecía en el seguimiento. Eran 10.

## Diagnóstico

Horas en UTC. Sale de los mensajes y documentos en Postgres y de las trazas de Langfuse, donde la
sesión es el id del proyecto.

| Hora | Qué pasó |
|---|---|
| 20:45 | Se vincula la carpeta de Drive y arranca Idear |
| 20:52 | El equipo detiene la ideación. Tenían texto 70 de los 170 documentos |
| 20:53 | Pega el correo, de 2.801 caracteres. A Hugo le llegaron 1.500 |
| 20:54 | Sube el archivo a mano porque Hugo se lo pidió |
| 21:00 | La sincronización trae el mismo archivo desde Drive: queda duplicado |
| 21:01 | Termina la extracción del texto de todo el expediente |

No se sabe por qué detuvo la ideación. Lo probable es la espera: la pantalla no avisaba antes de
empezar que faltaban documentos por leer.

## Causa

1. **Correo cortado.** `mensajesParaHugo` recortaba cada mensaje a 1.500 caracteres. Solo pasaba en
   los chats de Ideación.
2. **Archivo que no estaba.** Hugo solo veía el expediente. No tenía cómo mirar la carpeta de Drive ni
   saber que la primera copia seguía en curso.
3. **Lo conversado no llegaba al ideador.** Reintentar la ideación la habría lanzado sin nada de lo
   que se acordó en el chat.
4. **Cruce a ojo.** Hugo leía los dos cuadros y comparaba los nombres él. Una búsqueda que dio 0 filas
   no la reportó.
5. **Respuestas largas.** De 2.870 a 7.355 caracteres, con la misma cita de la norma casi en cada
   turno. La fila sin cruzar iba perdida entre lo demás.

## Solución

1. Los mensajes van completos y el ideador recibe lo conversado (`ed3e61b`).
2. `revisarDrive` compara en el momento la carpeta con el expediente (`64adb2a`).
3. `cruzarTablasExpediente` empareja los dos cuadros en código (`cruce-tablas.ts`) y siempre devuelve
   las filas sin pareja de los dos lados y las que coinciden con varias.
4. `REGLA_BREVEDAD` y `RECORDATORIO_TURNO` (`conversaciones/reglas-respuesta.ts`) ponen un largo y piden
   no repetir lo ya dicho.
5. El chat avisa, antes de idear, cuántos documentos faltan por leer. El ideador también espera a que
   termine la primera copia de Drive: antes podía empezar entre una tanda de archivos y la siguiente.

Con los dos Excel reales, la herramienta da 22 filas de la donación: 8 cruzan (4 verdes, 2 amarillas y
2 por validar), 1 es ambigua y 13 no aparecen. De esas 13, tres son filas de sede principal o de "Todas"
las sedes y las otras 10 son las que faltaban.

## Lo que enseñó la prueba con DeepSeek

Se repitió el turno del alcance con los mensajes reales:

| Versión | Usó el cruce | Palabras |
|---|---|---|
| Regla en las instrucciones | 1 de 4 | 465 a 580 |
| Con recordatorio como último mensaje del turno | 4 de 4 | 281 a 429 |
| Con las filas sin pareja de los dos lados | 6 de 6 | 237 a 397 |

- **Una regla en unas instrucciones largas no basta.** El modelo la cumplió cuando fue también en el
  último mensaje.
- **Un error de herramienta debe decir cómo seguir.** Con solo "no tiene la columna", Hugo se rindió y
  comparó los nombres él. Ahora trae los encabezados y pide repetir la llamada.
- **El resultado no puede depender del orden.** Al poner primero el cuadro largo se perdían las
  sedes que no aparecían.

Sigue sin ser perfecto: en 2 de las últimas 6 respuestas Hugo no nombró las 10 sedes. El dato está en
el resultado de la herramienta.

## Lo que el equipo tuvo que dictar después

La idea pasó el validador en la primera versión, con solo observaciones medias, y se entregó sin
corregirlas: el ideador solo corregía si había una grave. El equipo dictó en el chat la matrícula, los
soportes, los vacíos y el proyecto parecido que la propia investigación había encontrado.

Ahora las observaciones medias también lanzan la corrección, el código señala las secciones vacías y
el ideador tiene reglas sobre borradores, matrícula, documentos que se contradicen y duplicidad. Se
repitió la ideación dos veces con DeepSeek y los mismos mensajes: las dos llegaron solas a los 14.995
estudiantes, con 11 y 15 soportes, y trataron los certificados como borradores. La corrección suma
unos dos minutos.

Ninguna de las dos señaló las 13 sedes verdes que la matriz departamental tiene con otro concepto, y en
una el BPIN del proyecto parecido no quedó entre los datos por confirmar.

## Cómo detectarlo otra vez

- Respuestas de `conversar-ideacion` con "llegó cortado" o "súbelo al expediente".
- Turnos que hablan de filas excluidas o descontadas sin una llamada a `cruzarTablasExpediente`.
- Documentos con el mismo nombre, uno subido a mano y otro de Drive, con minutos de diferencia.
