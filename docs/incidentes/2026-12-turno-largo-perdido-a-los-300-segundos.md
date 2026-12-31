# Un turno largo se perdió completo a los 300 segundos

**Fecha:** 31 de diciembre de 2026
**Entorno:** producción (DeepSeek V4.1 Flash en DeepInfra, esfuerzo Alto)
**Impacto:** un pedido de rehacer un cronograma terminó en «No pude contestar este mensaje», después de diez minutos y dos intentos.

## Síntoma

Los pasos de Hugo se veían en el chat, de pronto empezaron de nuevo y al recargar la página desaparecieron. Al final salió
el mensaje de error, sin ningún archivo.

## Causa

El turno completo es un solo paso de Inngest, y Vercel mata la función a los 300 segundos (`maxDuration`).

| Intento | Qué alcanzó a hacer |
|---|---|
| Primero | Casi cuatro minutos pensando. A los 277 segundos generó el Excel con las cuatro hojas, y el control de cronogramas lo devolvió dos veces: por no declarar las fechas y porque la gerencia terminaba una semana antes |
| Segundo | Empezó de cero, pensó más de dos minutos en una sola tanda y no alcanzó a generar el archivo |

- Nada en el turno miraba el reloj, y lo hecho solo vivía en memoria.
- El reintento repite todo con el mismo límite, así que casi siempre termina igual.
- El control de cronogramas se midió en Medio y con un libro más pequeño. No se midió contra este límite.
- Los pasos se mandan solo en vivo. Al recargar no hay nada que mostrar hasta la siguiente herramienta.

## Solución

El turno mira el reloj (`src/features/agentes/domain/tiempo-del-turno.ts`):

1. A los 250 segundos se corta el trabajo, aunque esté pensando o corriendo una herramienta.
2. Se entrega lo que haya. Si el último Excel se había devuelto para corregir, sale con la lista de lo que no cuadra.
3. Hugo tiene hasta el segundo 283 para escribir una respuesta corta con lo que alcanzó y lo que faltó. Si no alcanza, la
   escribe el código.
4. Queda un botón para seguir. El turno siguiente puede leer el script del archivo y partir de él. Si el archivo ya se había
   entregado, el botón no sale.

Lo mismo pasa si la respuesta no cabe en el tope de salida y ya había un archivo: antes se perdía.

## Lo que se midió

Con DeepSeek, en local, el expediente inventado de [la evaluación del chat](../operaciones/eval-chat.md) y el pedido de correr
el cronograma. El corte se forzó antes de tiempo. No se esperó a un turno real de 250 segundos.

| Prueba | Resultado |
|---|---|
| Cinco turnos con el tiempo recortado, entre 40 y 95 segundos | Los cinco contestaron entre 5 y 14 segundos después del corte. Uno ya tenía el archivo. Los otros cuatro dijeron que no había |
| Cortar justo cuando se devuelve el Excel, primera versión | 3 de 3 entregaron el archivo con su lista. Una respuesta decía que iba sin cambios, y otra no alcanzó a escribirse |
| Lo mismo, con los arreglos | 4 de 4 entregaron el archivo y contestaron, sin negar los cambios |
| Pulsar el botón de seguir | 3 de 3 partieron del archivo anterior y entregaron otro que pasó el control, entre 63 y 85 segundos |
| Dos turnos sin recortar, en Alto | Terminaron normal, en 86 y 91 segundos |

- **La respuesta que negaba los cambios.** Lo último que Hugo había leído era que el Excel no se entregó. Ahora la primera
  frase la escribe el código (`INICIO_CON_RESCATE`).
- **La que no se escribió.** Lo más probable es que gastara el tope de 3.000 tokens pensando. Subió a 6.000.
- **El corte a los 250 segundos casi no quita turnos buenos.** De 1.473 trazas de producción entre el 11 y el 31 de
  diciembre, 2 terminaron entre 250 y 300 segundos.
- **El archivo rescatado puede estar mal.** Uno salió sin barras. La lista bajo la respuesta lo decía.

## Lo que queda abierto

- **Un trabajo de más de 250 segundos no termina en un solo turno.** Falta que siga solo en otra ejecución desde donde iba.
- **Si no hubo ningún archivo, el turno siguiente vuelve a leer todo.** Solo ve lo que quedó escrito en el chat.
- ~~Hugo calcula las semanas de cada actividad pensando.~~ Resuelto el mismo día para los cronogramas que ya existen: lo hace
  el código y el mismo pedido toma entre 40 y 119 segundos
  ([medición](../operaciones/eval-chat.md#correr-un-cronograma-con-la-herramienta)).
- Los pasos siguen sin guardarse mientras trabaja, y al recargar desaparecen.
- El chat personal tiene el mismo límite y no se cambió.

## Lo que enseñó

- **Un control que hace repetir trabajo gasta tiempo.** Hay que medirlo contra el límite del turno, no solo por lo que atrapa.
- **Lo que solo vive en memoria se pierde con la función.**
