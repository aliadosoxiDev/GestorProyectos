# Ideas casi vacías y palabras mal escritas con DeepSeek

**Fecha:** encontrado el 2026-12-29 al comparar versiones del modelo
**Entorno:** pruebas en local contra DeepInfra, con el expediente de Risaralda TIC. Producción usaba la misma versión.
**Impacto:** respuestas del chat con muchas palabras mal escritas e ideas sin fuentes ni soportes.

## Síntoma

- Alrededor de una de cada once respuestas largas del chat traía errores como «projecto» o «necesidade», casi
  siempre muchos en la misma respuesta.
- Una idea podía salir genérica o casi vacía aunque Hugo hubiera leído bien el expediente.

## Causa

- **Las palabras.** Pasa con `DeepSeek-V4.1-Flash-1017`, también con temperatura 0 y con `min_p`. No se sabe si es
  del modelo o de cómo lo sirve DeepInfra.
- **Las ideas.** El ideador lee y después pasa lo leído a una ficha. Si DeepSeek razona en ese segundo paso, a veces
  entrega la ficha casi vacía.

## Solución

1. Se usa `DeepSeek-V4.1-Flash-1214` (`MODELO_DEEPINFRA`, en `src/lib/ai/models.ts`), que cuesta lo mismo.
2. La ficha de la idea y los formatos se escriben sin razonar con DeepSeek (`razonamientoFicha`). La lectura sí razona.
3. Una llamada que no dice cuánto razonar va con `none` (`conRazonamientoExplicito`). La 1017 no razonaba en ese caso.
   La 1214 sí, y el validador de la idea agotaba sus 16.000 tokens sin responder.

## Mediciones

| Prueba | 1017 | 1214 |
|---|---|---|
| Respuestas de 500 palabras con muchos errores, a la misma hora | 3 de 24 | 0 de 49 |
| Ideas completas, razonando al escribir la ficha | 1 de 3 | 0 de 3 |
| Ideas con fuentes y contenido, sin razonar al escribirla | No se midió | 5 de 5 |
| Validador de la idea, sin decir cuánto razonar | 6 de 6 | 0 de 6 |
| Validador de la idea, con `none` | No se midió | 6 de 6 |
| Plantilla MGA, con `medium` | 1 de 1 | 0 de 1, cortada |
| Plantilla MGA, con `none` | No se midió | 2 de 2 |
| Presupuestos con los tres componentes | 7 de 10 | 9 de 10 |

Una de las cinco ideas salió sin soportes. La matriz de riesgos sigue con `medium`: sin razonar salía vacía.

## Lo que queda abierto

- En producción desde el 2026-12-29 (`e40e3e8e`). Falta ver en Langfuse, con uso real, que la ortografía siga bien.
- La evaluación de requisitos y el documento técnico se probaron después: los dos terminan. La evaluación repitió 19 de
  22 veredictos. El documento no respetó el alcance, y no se sabe si es por el modelo
  ([plan del alcance](../planes/2026-12-alcance-vigente.md)). Las lecturas por lotes no se probaron.
- No hay corrector de palabras mal escritas, solo el de tildes. Se dejó para después de medir la 1214. Un diccionario
  (`dictionary-es` con `nspell`) reconoció los 28 errores probados, pero necesita una lista de palabras del oficio.
- Las ideas hechas antes del cambio pueden estar incompletas. Se corrigen al volver a idear.

## Lo que enseñó

- **Una versión nueva del modelo se prueba en cada agente, no solo en el chat.** En el chat todo salía bien.
- **Lo que no se envía lo decide el proveedor**, y puede cambiar de una versión a otra.
