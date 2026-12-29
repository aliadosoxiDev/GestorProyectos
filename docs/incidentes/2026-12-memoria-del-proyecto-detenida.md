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

3. **Volvió a pasar en producción** el 2026-12-23: con la memoria en 3.966 caracteres, DeepSeek devolvió el
   mismo texto de 5.550 en los dos acortes, y el reintento quedó en 4.839. Desde entonces el modelo no
   reescribe el resumen: propone cambios por línea y el código los aplica. Lo recién agregado no se puede
   borrar al acortar, y si todo falla el panel Memoria lo avisa (`fallo_en` en `memoria_proyecto`).

## Mediciones del arreglo por líneas

DeepSeek V4.1 Flash en DeepInfra, sobre esa misma memoria y turnos escritos para la prueba, 12 corridas por caso:

| Turno | Resultado |
|---|---|
| Tres decisiones del equipo | Entraron las tres en 12 de 12 |
| Una decisión y un pendiente cerrado | Entró la decisión en 10 de 12. Una corrida la omitió y otra se pasó por 37 caracteres |
| Consulta sin acuerdos | La memoria quedó idéntica en 12 de 12 |
| Decisión con la memoria vacía | Entró en 12 de 12 |

La memoria tenía 40 cifras distintas. La mediana conservada fue de 38 a 40, y en el peor caso 31. Un turno que
hay que acortar tarda de 6 a 14 segundos, en segundo plano. Con una memoria de 5.550 caracteres, que la app no
permite guardar, falló en 4 de 12.

Al medir se vio que sin exigir la cita el modelo reescribía la memoria en turnos que no decían nada, y que sin
proteger lo nuevo borraba al acortar la decisión que acababa de entrar.

## Mediciones de los prompts anteriores

Ya no se usan. Quedan porque muestran el efecto del razonamiento en el tope de salida.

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
dentro de `maxOutputTokens`. Desde el 2026-12-29 la app envía `none` cuando la llamada no lo fija
([por qué](2026-12-ideas-casi-vacias-con-deepseek.md)).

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

- **Con la memoria llena siempre se pierde algo.** Quitar líneas de detalle es parte del acorte. Lo que se
  quita sigue en los hilos y Hugo lo encuentra con `buscarHilos`.
- **La salida del modelo a veces no es JSON válido.** Se vio en 1 de 72 corridas. Inngest reintenta una vez.
- **El aviso guarda solo el último fallo**, no una lista de turnos perdidos.

## Cómo verificarlo

`src/features/conversaciones/data/memoria.db.test.ts` cubre el acorte, el aviso y que un fallo no toque lo
guardado, con el modelo simulado. `domain/cambios-memoria.test.ts` cubre cómo se aplican los cambios. En Inngest, `actualizar-memoria` no debe fallar con "El resumen de la
memoria sigue sin caber".
