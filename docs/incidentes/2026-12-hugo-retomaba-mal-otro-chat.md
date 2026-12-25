# Al retomar una cotización de otro chat, Hugo perdía avisos, archivos y la región

**Fecha:** 2026-12-24
**Entorno:** local (Qwen y DeepSeek)
**Impacto:** un proyecto. Una cotización de $340 millones se retomó sin decir que esas aulas no estaban en la
ficha, y al cambiar la cantidad pasó a $736,9 millones por cambiar de región.

## Síntoma

Se pidió en Estructuración una cotización hecha en un chat de Ideación. Las cifras coincidían, pero:

1. Omitió el aviso de que las aulas de mobiliario no hacen parte de la ficha.
2. Dijo que el simulador estaba en el otro chat, sin entregarlo.
3. Dio la fecha del día siguiente.
4. Con "¿y si son 25 de primaria?" cotizó en la Región 1 y no en la 8, y la diferencia no era comparable.

## Causa

| Falla | Causa |
|---|---|
| Aviso y archivo perdidos | `buscarHilos` entregaba 800 caracteres por mensaje, y los dos iban al final |
| Fecha corrida | La búsqueda daba la hora en UTC |
| No encontraba el chat | Buscaba la frase exacta: "simulador aulas primaria Balboa" no traía nada, y Hugo volvía a cotizar |
| Cambio de región | La herramienta tomaba siempre la región del departamento y no conocía la cotización anterior |
| Diferencia equivocada | Hugo la calculaba de cabeza |

Entregarle el mensaje completo no bastó para el aviso: aun viéndolo, el modelo lo omitía.

## Solución

| Commit | Qué cambió |
|---|---|
| `0e4697d` | Hasta 3.000 caracteres por mensaje, hora de Colombia y los archivos, que Hugo vuelve a entregar |
| `feadc0d` | El recordatorio de cada turno pide decir si lo que se cotiza no está en la ficha, y buscar antes de recalcular |
| `8527cb6` | Búsqueda por palabras sueltas, sin orden, tildes ni plurales |
| `181ad6b` | El simulador recibe la cotización anterior, conserva su región, calcula la diferencia y avisa si falta un ítem |

| Medición (Qwen y DeepSeek) | Antes | Después |
|---|---|---|
| Avisa que las aulas no están en la ficha, en la cotización retomada | 1 de 9 | 6 de 6 |
| "¿y si son 25 de primaria?" en la misma región | 0 de 5 | 5 de 5 |
| "¿y con 25, pero en la Región 1?" | 2 de 5 | 5 de 5 |

Los casos quedaron en `test/fixtures/chat-retomar-risaralda.json` y
`test/fixtures/chat-seguido-risaralda.json`. Se corren como dice
[Medir a Hugo](../operaciones/eval-chat.md).

## Lo que queda abierto

- La búsqueda no reconoce sinónimos: "pupitres" no encuentra "mobiliario".
- Todo se midió con un proyecto y una cotización.
- De vez en cuando omite la fecha del chat.
- En 3 de 6 respuestas sobre los computadores agregó pendientes que nadie pidió.

## Lo que enseñó

- **Un fragmento recortado parece completo.** El modelo no sabe que al final había un aviso.
- **Comparar con la ficha de hoy sirve más que repetir un aviso viejo.** La regla que funcionó le pide
  revisar si lo retomado está en la ficha.
- **Una herramienta que se vuelve a llamar necesita lo que decidió la vez anterior.** Si no, cada llamada
  empieza de cero y las cifras dejan de ser comparables.
- **Las preguntas sueltas no miden una conversación.** El cambio de región solo salió al seguir el chat.
