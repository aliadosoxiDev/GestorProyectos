# La memoria del proyecto se detuvo sin avisar: el resumen estaba lleno y cada actualización se descartaba

**Fecha:** 2026-12-22
**Entorno:** no quedó registrado dónde se observó. El código era el mismo en local y en producción.
**Impacto:** cuando el resumen compartido de un proyecto se acercaba a su límite, los turnos nuevos
dejaban de sumarse. Hugo seguía respondiendo, pero con una memoria vieja, y el equipo no veía
ningún aviso.

## Síntoma

El resumen de la memoria del proyecto deja de cambiar aunque los hilos sigan. En Inngest, la función
`actualizar-memoria` falla en cada turno con "Resumen incompleto o demasiado largo".

## Causa

`resumirTurno` (`src/features/conversaciones/server/resumir-turno.ts`) le pide al modelo el resumen
completo actualizado y admite 4.000 caracteres. Si el resultado los pasaba, lanzaba un error y se
perdía el turno. Como el resumen anterior seguía casi lleno, el turno siguiente tendía a fallar igual.

## Solución

1. Commit `1980d32`: si el resumen no cabe, se le pide al modelo acortarlo, hasta dos veces. El
   tope de salida pasó de 2.000 a 3.000 tokens. Si aun así no cabe, falla sin tocar lo guardado.
2. En el cambio que agrega este documento, el prompt de acortar conserva la fase, la fecha y el título
   de origen de cada punto, pide 3.000 caracteres en vez de 3.500 y prohíbe responder con preguntas o
   notas.

## Mediciones

Contra DeepInfra con `deepseek-ai/DeepSeek-V4.1-Flash-1017`, los prompts del código, tope de 3.000
tokens y datos inventados y repetitivos. No se probó con conversaciones reales ni con Qwen.

**Esfuerzo.** Con los prompts de `1980d32`, seis llamadas para sumar un turno y seis para acortar:

| `reasoning` | Cortadas por el tope | Tokens de razonamiento |
|---|---|---|
| Sin fijar | 0 de 12 | 0 |
| `none` | 0 de 12 | 0 |
| `low` | 6 de 12 | 1.426 a 3.000 |
| `medium` | 10 de 12 | 1.310 a 3.000 |

Por eso la llamada no fija `reasoning`. Agregarlo "para ahorrar" la rompe: el razonamiento cuenta
dentro de `maxOutputTokens`.

[El incidente de la plantilla MGA](2026-12-plantilla-mga-cortada-en-el-tope-de-salida.md) dice que
DeepSeek sí razona si no se fija el nivel. Aquella llamada usa salida estructurada y esta es texto
plano. No se ha medido si esa es la diferencia: hay que medir cada llamada, no extrapolar.

**Acortar.** Un resumen de 4.900 caracteres, o de algo menos sin su última línea cortada:

| | Prompt de `1980d32` | Prompt actual |
|---|---|---|
| Caben en 4.000 caracteres | 6 de 6 | 48 de 48, 3 en el segundo intento |
| Conservan al menos 16 de las 20 fechas | 0 de 6 | 33 de 48 |
| Conservan las 16 cifras revisadas | 6 de 6 | 48 de 48 |
| Conservan los 16 topes de presupuesto | 6 de 6 | 47 de 48 |

## Riesgos abiertos

- **Una negativa se guardaría como memoria.** En una prueba intermedia, con la entrada cortada a media
  frase, DeepSeek contestó "No puedo generar el resumen acortado". El código solo revisa que el texto
  termine y quepa. Con el prompt actual no pasó en 48 intentos, pero nada lo impide.
- **Al unir muchos puntos todavía se pierden fechas**, como muestra la tabla.
- **El fallo sigue sin verse en la app.** Si dos acortes no bastan, solo queda el error en Inngest.

## Cómo verificarlo

`src/features/conversaciones/data/memoria.db.test.ts` cubre el acorte y que un fallo no toque lo
guardado, con el modelo simulado. En Inngest, `actualizar-memoria` no debe fallar con "El resumen de la
memoria sigue sin caber" ni con "El resumen de la memoria llegó incompleto".
