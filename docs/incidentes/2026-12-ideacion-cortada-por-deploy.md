# Una ideación falló con "invalid status code: 500" porque un deploy cambió sus pasos a mitad de la corrida

**Fecha:** 2026-12-17
**Entorno:** producción (Vercel, Inngest Cloud, SDK `inngest` 4.27.0)
**Impacto:** una ideación del proyecto "[Pruebas]Fortalecimiento de la calidad educativa mediante
conectividad" (222 documentos) quedó como fallida con "La ideación falló: invalid status code: 500".
Se perdieron la investigación y la primera propuesta ya pagadas. Reintentar funciona, porque la
corrida nueva arranca entera con el código desplegado.

## Síntoma

Al rato de pedir la idea, la tarjeta "Idea del proyecto" mostró "Falló, intenta de nuevo" con el
mensaje `invalid status code: 500` y el botón "Reintentar en Agente ideador".

## Diagnóstico

Con la API REST de Inngest Cloud y la signing key de producción (`INNGEST_SIGNING_KEY` en
`.env.produccion`):

1. `GET /v1/events` mostró un `inngest/function.failed` a las 19:34:55 UTC. Su `data.error` traía
   la corrida `01MA2QT5TX7MRN94PVH8FJWM8A` de `gestor-proyectos-idear-proyecto` y este error:

   ```
   Could not find step "cdddd1a9e85c9b5522482fffb6744be08a2fbb50" to run; timed out.
   Found new steps: planear-lectura (6d35cd17ff5e64ed0f3179674c336398a1719d14).
   message: invalid status code: 500
   ```

2. El SDK identifica cada paso con el SHA-1 de su id (`hashId` en
   `node_modules/inngest/components/execution/engine.js`). `cdddd1a9…` es el SHA-1 de `validar-1`.
   Inngest pidió ejecutar `validar-1`, que había planeado la versión anterior, y el código que
   respondió llegó a `planear-lectura`, un paso que no existía cuando empezó la corrida.
3. La línea de tiempo cuadra con un deploy (horas UTC):

   | Hora | Evento |
   |---|---|
   | 19:31:07 | Push de `977242a` (lectura por lotes del expediente) a `main`. Vercel empieza a desplegar |
   | 19:31:37 | Llega `ideacion/solicitada` y empieza la corrida con el deploy anterior |
   | ~19:34 | Con el deploy anterior terminan `investigar` e `idear-1`. Inngest planea `validar-1` |
   | 19:34:55 | La petición de `validar-1` llega al deploy nuevo. El SDK no encuentra el paso y responde 500. La corrida falla |

   La hora del push sale de `git reflog show --date=iso origin/main`.

## Causa

`977242a` metió los pasos `planear-lectura` y `leer-lote-N` entre `investigar` e `idear-1` en
`src/inngest/functions/idear-proyecto.ts`. Inngest reanuda una corrida volviendo a ejecutar la
función desde el principio y saltando los pasos memorizados. Por eso exige que el código produzca la
misma secuencia de pasos en cada llamada. Una corrida que empieza con una versión y sigue con otra
de distinta secuencia no se puede reanudar.

El SDK no lo trata como un error del paso sino como un fallo de la petición. La corrida falló sin
reintentos útiles y `onFailure` guardó en la ideación el `message` genérico, `invalid status code:
500`, sin el detalle que explica la causa.

## Solución

Ninguna en el código por ahora. La ideación afectada se reintenta desde la interfaz. Qué medida
tomar para que un deploy no corte corridas en curso queda pendiente de decidir.

## Cómo detectarlo otra vez

- Un `inngest/function.failed` con `Could not find step "…" to run` y `Found new steps` en
  `data.error.error`. Comparar la hora con el último push a `main`.
- El hash del paso que falta es el SHA-1 de su id: `printf 'validar-1' | shasum` dice qué paso
  esperaba la corrida.
- Pasa con cualquier función durable (ideación, formulación, evaluaciones) cuando un deploy añade,
  quita, renombra o reordena pasos mientras hay corridas en curso, sobre todo las largas o las que
  esperan un evento con `step.waitForEvent`.
