# El validador de ideas daba por buenas cifras y fuentes que nadie había comprobado, y cambiaba de criterio con la misma ficha

**Fecha:** 2026-12-22 y 2026-12-23
**Entorno:** producción (Vercel, Inngest Cloud, DeepSeek V4.1 Flash en DeepInfra, Langfuse Cloud)
**Impacto:** una persona y dos proyectos. Una ficha pasó sin observaciones con cifras citadas al
municipio equivocado y una resolución que no estaba en el expediente. Corregirla tomó ocho rondas de
chat, revisión de trazas y despliegue. Ninguna de esas ideas se había aprobado.

## Síntoma

Empezó con una pregunta sobre la ficha del proyecto de mobiliario: ¿cada causa necesita un efecto?
La MGA no lo pide, pero entre los efectos había un riesgo del proyecto, un límite del alcance y una
causa repetida. Al corregirlos en el chat y leer las trazas de cada ronda fueron apareciendo más
fallas, casi todas del mismo tipo: **el dictamen afirmaba un respaldo que no existía**.

## Diagnóstico

Sale de las trazas de Langfuse, de la ficha guardada en Postgres y del texto extraído de los
documentos, comparados en solo lectura.

| Ronda | Qué se vio |
|---|---|
| 1 | Hugo puso como efectos datos de 2024 y 2025, anteriores al sismo, y la repitencia de un colegio como si fuera del municipio. Dijo que la idea pasaba y el validador había devuelto `pasa: false` |
| 2 | Con casi la misma ficha, una observación alta pasó a media y otra pidió lo contrario de la anterior |
| 3 | La suma de 14.995 estudiantes era correcta, pero el cotejo no la reconocía: se calculó en otro turno y la fuente guardaba una descripción en vez del archivo |
| 4 | El cruce emparejó dos sedes Santa Elena con la misma fila, y Hugo escribió en la ficha que una estaba duplicada |
| 5 | La Resolución 05548 citada en causas y efectos no estaba en el expediente. Solo la describía otro documento |
| 6 | La deserción de Mistrató y Santuario, citada a la encuesta de Santa Rosa, salía como encontrada. El cotejo avisó que tres totales no aparecían y el validador los dio por respaldados |

## Causa

1. **El cotejo comparaba dígitos, no valores.** Sin separadores, 6,1 es igual a 61 y 6,0 a 60. En una
   encuesta larga casi cualquier porcentaje "aparece".
2. **Lo que no se podía cotejar se omitía en silencio.** Una fuente con una descripción, con las tildes
   en otra forma Unicode (`ó` como dos caracteres) o sin carpeta no encontraba su archivo, y su cifra no
   llegaba al validador ni como dudosa.
3. **Las cuentas vivían un turno.** Una suma hecha en un chat no existía para el siguiente.
4. **El validador no tenía memoria.** Cada dictamen empezaba de cero.
5. **Las reglas estaban solo en las instrucciones.** El modelo recibía el aviso y no lo observaba, o
   escribía una explicación donde iba una etiqueta.
6. **El cruce era por nombre parecido** aunque los dos cuadros traían el código DANE. Además, una fila de
   título encima del encabezado impedía leer la matriz.
7. **Una regla del ideador invitaba al error.** Le pedía dejar "la necesidad completa entre los
   efectos", y la copiaba como una nota sobre lo que quería el equipo.

## Solución

| Commit | Qué cambió |
|---|---|
| `896226a` | Solo causas directas. Un riesgo, un límite o una causa repetida no es un efecto. La vista usa puntos y no números, para que no parezcan parejas |
| `33a0912` | Reglas para los datos anteriores a la emergencia y las cifras de un solo colegio. El veredicto que lee Hugo lo arma el código |
| `a52fefd` | Las cuentas se guardan con la idea y el validador recibe su dictamen anterior con lo que cambió (migración `0084`) |
| `52a138b` | Los archivos se reconocen con otras tildes, sin carpeta o sin extensión. Cada causa y cada efecto tiene un campo fijo con etiquetas cerradas |
| `15a23ad` | Una fila que comparte su pareja con otra de nombre distinto queda como ambigua. Hugo cruza por código DANE |
| `fddd161` | Observación de código con las fuentes que no corresponden a ningún archivo |
| `18ef43d` | El cotejo compara valores. Observación de código con las cifras sin respaldo |

El último cambio, en las instrucciones del ideador, pide escribir la necesidad completa como algo que
le pasa a la población y no dar por hecho un daño de la emergencia que ningún documento prueba. Va en
el mismo envío que este documento.

Cómo funciona hoy está en [producto/ideacion.md](../producto/ideacion.md).

## Qué se comprobó y qué no

- **Con DeepSeek en producción:** el cruce por DANE dio 137 de 137 sedes y 14.995 estudiantes. Hugo
  corrigió las fuentes, separó las encuestas por municipio y recalculó las 711, 862 y 591 piezas. La
  ficha pasó sin observaciones y con todas las cifras citadas al expediente encontradas.
- **Solo con el modelo local y pruebas:** las dos observaciones de código. En producción todavía
  no han salido: las dos fichas validadas después del último despliegue ya estaban corregidas en el chat.
- **Sin comprobar:** las reglas nuevas del ideador. En seis corridas reducidas con el modelo local, la
  nota que se vio en producción tampoco salió con las instrucciones anteriores. Falta idear un proyecto
  nuevo con DeepSeek.

## Lo que se probó y se descartó

Se quiso que el validador observara cuando el problema atribuye al sismo un daño que la misma ficha
reconoce sin probar. En la idea de conectividad decía "pérdida de conectividad a causa del sismo" y
ningún documento describía redes o equipos dañados. Tres diseños con el modelo local:

| Diseño | Resultado |
|---|---|
| Preguntarlo con dos respuestas de sí o no | Señaló también la ficha ya corregida y la del mobiliario |
| Copiar la frase exacta del problema | Escribía un comentario en vez de copiarla, y la observación nunca salía |
| Escoger un fragmento del problema por su etiqueta | Vio la falla 2 de 2 veces y dio 5 avisos falsos en 6 corridas con fichas que no la tenían |

No se probó con DeepSeek. Se retiró porque un aviso falso sobre la emergencia haría corregir fichas que
están bien.

## Lo que queda abierto

- **Un número igual que mide otra cosa** sigue saliendo como encontrado: 9,5 era repitencia en la
  encuesta de Santa Rosa y deserción en la ficha. El validador recibe el contexto y tiene la instrucción
  de compararlo, pero solo lo notó en una de tres corridas.
- **La memoria del chat** corre varias veces seguidas por turno con resúmenes casi iguales. No se buscó
  la causa.

## Lo que enseñó

- **Lo que el código puede saber no se le pregunta al modelo.** Que una cifra o un archivo no esté es un
  hecho: lo observa el código. Al modelo se le deja lo que pide juicio.
- **Un "no se pudo comprobar" tiene que verse.** Omitirlo se lee como comprobado.
- **Un campo por elemento, con etiquetas cerradas.** Con listas libres, el modelo local repetía efectos
  hasta cortar la respuesta y DeepSeek escribía frases donde iba una etiqueta.
- **Una observación nueva se mide también con fichas que están bien.** El diseño que se descartó acertaba
  en la ficha con la falla. El problema solo se vio con las demás.
- **Que la idea pase no dice que el dictamen sea bueno.** Las fallas de la ronda 6 estaban en una ficha
  sin observaciones, y salieron al comparar cada cifra con su documento.

## Cómo detectarlo otra vez

- En la entrada del validador, líneas `NO aparece` del cotejo con un resumen que diga que las cifras
  están respaldadas.
- Cifras con decimales cuyo contexto en el cotejo habla de otro indicador o de otro municipio.
- El bloque `CIFRAS SIN COTEJAR` con nombres que parecen una descripción y no un archivo.
- Dos dictámenes seguidos que cambian la severidad de lo mismo sin que la ficha haya cambiado.
