# Al crear un proyecto desde el expediente, Hugo no pudo responder: repitió un cambio hasta el tope de tokens

**Fecha:** 2026-12-17
**Entorno:** producción (Vercel, Inngest Cloud, DeepSeek V4.1 Flash en DeepInfra, Langfuse Cloud)
**Impacto:** un turno del asistente de nuevo proyecto falló con "Hugo no pudo responder". Reintentar
habría fallado igual, porque el muestreo es determinista. En la misma conversación, la ficha quedó
en Ideación aunque el proyecto iba en Estructuración, y por eso Hugo dio por cubiertos los mínimos
y el asistente habría descartado los campos técnicos.

## Síntoma

El equipo subió un expediente de 218 PDF (conectividad escolar en Risaralda). Hugo llenó 9 campos y
preguntó por la etapa. La persona contestó que faltaban cronograma, árbol de problemas, MGA,
documento técnico y presupuesto. Hugo contestó "el proyecto sigue en estructuración" y preguntó
quién lo ideó. A "Aliados Oxi", la interfaz mostró "Hugo no pudo responder".

## Diagnóstico

Trazas de `entrevista-proyecto` en Langfuse, leídas con la API v2 de observaciones como se explica en
[el incidente del hilo con DeepSeek](2026-12-hugo-sin-herramientas-en-el-hilo-con-deepseek.md#diagnóstico).

1. El turno fallido (traza `22a0519c7e…`, 18:40:54 UTC) termina con `finish_reason: length` y
   3.000 tokens de salida, el tope de `maxOutputTokens`. Tardó 12 s. Los turnos normales usan unos
   270 tokens.
2. La salida empieza bien: `texto`, `origen: "propio"` y `formuladoPor: "Aliados Oxi"` son
   correctos. En `cambios` vuelve a escribir los 12 campos de la ficha, aunque las instrucciones
   piden solo lo que cambió con la última respuesta, y después repite
   `{"campo":"nombre","valor":"Fortalecimiento de la calidad educativa…"}` decenas de veces hasta el
   corte. Con `temperature: 0` y `seed: 42` es un bucle de repetición.
3. El JSON cortado no se puede leer, `generateText` lanza `NoObjectGeneratedError`,
   `entrevistar-proyecto` publica `null` y la interfaz muestra el error. Langfuse no marca error
   porque la llamada al modelo terminó.
4. En el turno anterior (`e076d64076…`) el texto decía "sigue en estructuración" pero la salida traía
   `estado: "ideacion"`. Como la ficha no tenía etapa, el asistente la tomó: el input del turno
   fallido ya trae `"estado":"ideacion"` y `pendientes: ["origen"]`. En el turno de lectura también
   devolvió `ideacion` cuando aún preguntaba por la etapa. Ese turno no aplica la etapa.

## Causa

- **Bucle en `cambios`.** El esquema no impedía repetir campos y el modelo, con muestreo
  determinista, entró en repetición. Nada rescataba una salida cortada, así que un turno con el
  texto completo se perdía entero.
- **Etapa equivocada.** El esquema pedía el identificador interno del estado:
  `ideacion | expediente | en_formulacion`. La etapa que la persona ve como Estructuración se llama
  `expediente` en el código, y el modelo devolvía `ideacion` para "estructuración". Además, devolvía
  una etapa antes de que la persona la dijera.

## Solución

En `features/proyectos/entrevista.ts` y `features/proyectos/server/entrevistar.ts`:

1. El modelo responde con `salidaHugoSchema`, que nombra la etapa como en la interfaz
   (`ideacion | estructuracion | formulacion`, o `null` si la persona no la ha dicho).
   `respuestaDeSalida` la traduce al estado. Las instrucciones piden que la etapa del texto y la de
   la salida coincidan.
2. `respuestaDeSalida` deja un solo cambio por campo y descarta valores vacíos. Las instrucciones
   piden cada campo una vez y no repetir valores que ya están en la ficha.
3. Si la salida se corta en el tope (`NoObjectGeneratedError` con `finishReason: "length"`),
   `salidaCortada` la rescata con `parsePartialJson`. `cambios` va al final del esquema: si el
   corte cayó ahí, el texto, la etapa, el origen y la descripción están completos. Se descarta el
   último cambio, que puede estar truncado. Si el corte cayó antes, el turno falla como antes.

Se reprodujeron los dos turnos de producción con su input real contra DeepInfra: el primero
devuelve `estado: "expediente"` y el segundo responde sin bucle.

## Cómo detectarlo otra vez

- Una generación de `entrevista-proyecto` con `finish_reason: length` o con miles de tokens de
  salida. En los logs de Inngest, el aviso `entrevista-proyecto: salida cortada en el tope` indica
  un rescate.
- Una ficha cuya etapa no coincide con la que Hugo nombra en el texto.
- Al dar a un modelo un enum de identificadores internos, revisar que se entiendan sin conocer el
  código. Si no, nombrar las opciones como las ve la persona y traducirlas en el servidor.
