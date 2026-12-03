# La revisión humana de una evaluación no se refleja hasta recargar

**Fecha:** 2026-12-02
**Entorno:** local (Inngest Dev Server). Afecta igual a producción porque depende del flujo, no del entorno.
**Impacto:** después de aprobar o rechazar, la tarjeta seguía en "Pendiente". Si se pulsaba otra
vez, salía "No se pudo registrar la revisión. Intenta de nuevo.", aunque la revisión sí había
quedado registrada.

## Síntoma

1. En la página del proyecto, en la tarjeta "Revisión humana", se pulsa Aprobar o Rechazar.
2. La tarjeta no cambia y sigue en "Pendiente".
3. Al pulsar de nuevo, aparece el error en rojo.
4. Al recargar, la tarjeta muestra el estado correcto (por ejemplo, "rechazada", con el
   proyecto de vuelta en borrador).

## Diagnóstico

`revisarEvaluacion` (`src/features/evaluaciones/actions.ts`) no escribe la decisión. Solo
comprueba que la evaluación esté en `esperando_revision`, envía el evento
`evaluacion/revisada` y llama a `refresh()`. La decisión la escribe el paso
`registrar-revision` de `src/inngest/functions/evaluar-completitud.ts`, que está pausado en
`step.waitForEvent` y retoma en segundo plano.

Por eso hay una carrera:

- `refresh()` vuelve a renderizar la página antes de que Inngest ejecute `registrarRevision`, así
  que la evaluación todavía figura en `esperando_revision`.
- La página solo se refresca sola (`AutoRefresco`) mientras la evaluación está `pendiente` o
  `en_curso`. En `esperando_revision` no hay refresco y la tarjeta se queda desfasada.
- En el segundo clic, Inngest ya registró la decisión, `estaEsperandoRevision` devuelve `false`,
  la acción lanza `La evaluación no está esperando revisión` y el formulario muestra el error
  genérico.

## Causa

La acción supone que `refresh()` basta para mostrar el resultado, pero ese resultado lo escribe
un proceso asíncrono que todavía no ha terminado.

## Solución

`FormularioRevision` (`src/features/evaluaciones/components/acciones-evaluacion.tsx`) marca la
revisión como enviada cuando la acción responde bien. Desde ese momento:

- muestra "Registrando tu revisión…" y bloquea el comentario y los botones,
- activa `AutoRefresco` cada 1,5 s hasta que la evaluación cambia de estado. Entonces el panel
  muestra la tarjeta de aprobada o rechazada y el formulario se desmonta.

## Para reutilizar

Toda Server Action que solo dispara un evento de Inngest y espera un cambio de estado tiene esta
carrera. La interfaz no puede confiar en el `refresh()` de la acción: necesita un estado
intermedio visible y refresco hasta que el proceso escriba el resultado. `solicitarEvaluacion` no
la tiene porque crea la evaluación en `pendiente` de forma síncrona, y ese estado ya activa
`AutoRefresco`.
