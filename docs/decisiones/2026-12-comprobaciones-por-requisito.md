# Comprobaciones por requisito y tipología del proyecto

**Fecha:** diciembre de 2026.

## Contexto

Tres proyectos con el mismo expediente (dotación TIC en Risaralda) quedaron en 94 %, 94 % y 100 %.
Toda la diferencia era OXIR-14 (requisitos sectoriales), que la votación de tres corridas
([decisión anterior](2026-12-evaluacion-por-votacion.md)) dejaba 2 a 1 hacia un lado o hacia el
otro. Las corridas que lo marcaban "parcial" exigían el registro fotográfico del mobiliario
actual, que el Anexo 1 pide a la tipología de mobiliario escolar (pág. 57), no a la de equipos de
cómputo y TIC (págs. 63 a 67). Es el mismo error que ya se había corregido en OXIR-12E con
instrucciones: un requisito que reúne muchas exigencias le deja al modelo un juicio de conjunto, y
en ese juicio mezcla tipologías.

Licitarus resuelve lo mismo en su veredicto de habilitación (`licitarus:lib/chat/elegibilidad.ts`,
`decidirVeredicto`): el modelo responde preguntas puntuales y una regla en código decide.

## Decisión

- **Comprobaciones en el catálogo.** Un requisito puede traer una lista de preguntas concretas
  tomadas de la norma, con su página (`requisitos.comprobaciones`). Cada una puede limitarse a
  ciertas tipologías y puede tener una condición ("solo si el proyecto incluye conectividad").
- **El modelo responde, el código decide.** El evaluador responde cada comprobación con "si",
  "no" o "no aplica" y una frase de evidencia, antes del veredicto. El veredicto sale de
  `veredictoPorComprobaciones` (`src/features/evaluaciones/domain/comprobaciones.ts`): todas sí, cumple.
  Alguna no, parcial. Ninguna sí, no cumple. Una sin respuesta, o un "no aplica" en una
  comprobación sin condición, cuenta como "no".
- **La lista es cerrada.** Las instrucciones le dicen al modelo que las comprobaciones son todo lo
  que se revisa en ese requisito. Un certificado solo cuenta si está en el expediente como
  documento propio: que la carta lo liste como anexo no basta.
- **Tipología del proyecto** (`proyectos.tipologia`, catálogo en
  `src/features/catalogos/tipologias.ts`). Dentro de una línea, el Anexo 1 separa los requisitos
  por tipología. Se pide al crear el proyecto (Hugo la deduce) y se corrige desde la ficha. Por
  ahora solo educación pública tiene tipologías.
- **Se vota cada pregunta, no el veredicto.** Con las tres corridas, cada comprobación queda con la
  respuesta de la mayoría (en un empate, "no") y el veredicto sale de esas respuestas. Votar el
  veredicto amplifica el ruido: en la primera evaluación real cada corrida falló en una pregunta
  distinta de las diez de OXIR-07, las tres dieron "parcial" y ganó "parcial", aunque todas las
  preguntas tenían mayoría de sí. La evidencia de cada respuesta sale de una corrida que la dio.
- **Se guardan las respuestas** en `resultados_requisito.comprobaciones`, con la pregunta como era
  al evaluar y los votos de cada una. En esos requisitos `votos` queda en null: el consenso está
  en las preguntas, y la tabla marca "sin consenso" las que las corridas no respondieron igual.
- **El texto del modelo no contradice el veredicto calculado.** En un requisito con comprobaciones,
  la acción requerida se arma con las preguntas en "no" y no con el texto del modelo, que podía
  pedir exigencias fuera de la lista. La justificación del modelo se conserva solo si su veredicto
  coincide con el calculado, y en la consolidación solo si la corrida respondió todo igual que la
  votación. Si no, se arma con las respuestas y la evidencia de cada "no". En la consolidación, la
  acción requerida también se arma con el texto de las preguntas votadas en "no", aunque ninguna
  corrida haya respondido igual que la votación. Un requisito con
  comprobaciones que cumple queda sin riesgos: la lista es cerrada.
- **La huella lleva la versión de la consolidación** (`VERSION_CONSOLIDACION` en
  `src/features/evaluaciones/domain/consolidar.ts`). Los cambios a cómo se votan las corridas o se
  aplican las comprobaciones no tocan el prompt ni el esquema: sin esa versión, "Volver a evaluar"
  respondía "sin cambios" y dejaba un resultado armado con la regla anterior. Se sube al cambiar
  esa lógica.
- **Los requisitos sin comprobaciones siguen como antes:** el modelo da el veredicto de conjunto.
  Las listas se agregan requisito por requisito, empezando por los que reúnen más exigencias.

Primeras listas: OXIR-07 (documento técnico y cronograma, cualquier tipología) y OXIR-14 en
educación con equipos de cómputo y TIC, en el catálogo OXI-R de factibilidad. Llegan a bases
existentes con la migración `0026`, que no pisa listas editadas en la app.

## Lo que mostró la medición

`pnpm eval:estabilidad` con el BPIN 3, worker local (Qwen4-35B-A3B Q4), corridas sueltas sin
votación (6 de diciembre de 2026):

| | Expediente completo | Sin los documentos 15 y 16 |
|---|---|---|
| Sin comprobaciones | OXIR-14 parcial 5 de 5 (exigencia de otra tipología). 83 % a 94 % | OXIR-14 parcial 3 de 3 |
| Con comprobaciones | OXIR-14 cumple en las 8 corridas (5 de la primera versión y 3 de la final). 100 % en todas | OXIR-14 parcial 3 de 3, con 14.1, 14.5, 14.7 y 14.8 en "no" en las 3 |

Sin comprobaciones el veredicto no cambiaba al quitar el certificado de la secretaría de educación
y el anexo sectorial. Con ellas, sí, y dice qué falta. La primera versión aceptaba la mención de
un certificado en la carta como el certificado mismo (2 de 3 corridas). Eso llevó a la regla del
documento propio. Quedó variación en OXIR-07 (dos comprobaciones en una de tres corridas) y en
requisitos sin comprobaciones, que la votación cubre.

`--quitar <prefijo>` en el script deja fuera documentos solo en memoria, para probar que una lista
nueva detecta lo que falta y no solo que es estable.
