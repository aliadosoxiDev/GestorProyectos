# 2026-12 Búsqueda en internet de Hugo: qué se cambió y qué se midió

Registro del 27 de diciembre de 2026. Cómo se mide hoy está en
[eval-chat](../operaciones/eval-chat.md) y el aviso de páginas sin abrir, en
[el expediente en el contexto](../arquitectura/expediente-en-el-contexto.md#páginas-web-citadas-sin-abrir).

## Qué fallaba y qué se cambió

| Fallo | Cambio |
|---|---|
| SearXNG daba una lista vacía cuando sus motores estaban bloqueados | Tres motores, y un error que nombra los caídos |
| En local se gastaban créditos de Tavily | Fuera de producción se usa SearXNG, salvo con `BUSCADOR_WEB=tavily` |
| Hugo citaba páginas que no había abierto | Aviso en el chat y regla de abrir antes de citar |
| `leer_pagina` no abría Excel | Lee cada hoja con su encabezado |
| Hugo veía 400 caracteres de cada resultado, y Tavily entrega hasta unos 1.400 | Ve hasta 1.200 |
| Dijo que un dato del DANE no estaba publicado, y sí lo estaba | Regla: abrir los otros resultados oficiales y decir "no lo encontré" |
| Dio el número de un proyecto de ordenanza como el de la ordenanza | Regla: el número del proyecto no es el de la norma adoptada |

## Resultados

El buscador solo, con la consulta escrita a mano, sobre las 17 preguntas con respuesta:

- SearXNG encontró el documento en 14. No salieron los de `censo-putumayo`, `cupo-oxi-2024` ni `plan-mocoa`.
- Tavily había dado 17, pero el criterio aceptaba documentos parecidos. Sin `plan-quibdo`,
  `plan-risaralda` ni `calamidad-mocoa` serían como mucho 14. No se repitió con el criterio estricto.

El chat completo con DeepSeek, en orden:

| Medición | Buscador | Correctas |
|---|---|---|
| 20 preguntas, una vez, antes de los extractos largos y las dos reglas | SearXNG | 18 de 20 |
| Las mismas | Tavily | 16 de 20 |
| 20 preguntas, tres veces, con extractos largos y la regla de "no lo encontré" | SearXNG | 57 de 60 |
| `pobreza-choco-2025`, tres veces, igual | Tavily | 3 de 3 |
| `calamidad-mocoa`, `plan-quibdo` y `plan-risaralda`, tres veces cada una, igual | Tavily | 0 de 9 |
| Esas tres y `sin-respuesta-uvt-2031`, tres veces, con la regla del número y las preguntas ajustadas | SearXNG | 12 de 12 |

En la quinta fila el eval contó un acierto de `calamidad-mocoa` que se descartó al leerlo: Hugo citó el
máximo legal de 6 meses, no el plazo del decreto. La última fila no se compara con las anteriores:
las preguntas de Quibdó, Risaralda y Mocoa pasaron a decir "Busca en internet, no es de este
proyecto", porque a veces Hugo no buscaba al ver que eran de otro municipio, y la de la UVT dejó de
exigir una búsqueda.

Ningún buscador es mejor en todo. Tavily no trajo el acuerdo de Quibdó ni la ordenanza de Risaralda
entre 20 resultados, y SearXNG sí.

## Qué falta

- Medir con Tavily, que es el de producción, la regla del número del proyecto. SearXNG encuentra la
  ordenanza definitiva y no la pone a prueba.
- Comprobar que la cifra o el número de norma esté en lo que Hugo leyó. El aviso solo mira si abrió
  la página.
- Ver con preguntas reales del equipo si hacen falta seguido las normas municipales y departamentales
  que Tavily no trae, antes de pensar en otro buscador.
