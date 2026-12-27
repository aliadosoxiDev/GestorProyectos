# 2026-12 Presupuesto con DeepSeek: qué se midió, qué falló y qué se cambió

Registro del 27 de diciembre de 2026. Cómo funciona hoy está en [Presupuesto](../producto/presupuesto.md), y lo
que falta, en [el plan de los cinco expedientes](../planes/2026-12-hugo-cinco-expedientes-mga.md#cómo-retomar).

Se armó en local el presupuesto de cuatro proyectos aprobados con el modelo de producción, DeepSeek V4.1 Flash en
DeepInfra. Hugo solo vio los insumos. Fueron 16 corridas y costaron cerca de US$1,80, según los tokens registrados.

## En qué quedó

| Proyecto | Resultado |
|---|---|
| San Rafael | AIU de $5.692.699.277, igual al del ingeniero, en las dos corridas |
| Santa Rosa | Precios e IVA de las tres ofertas, $2.653.730.000, en las dos corridas |
| Segovia | AIU de $420.746.412, igual al del ingeniero, en las dos corridas posteriores a los arreglos |
| Córdoba | El paquete sale a su precio. La formación repetida se quita o se avisa, según lo que Hugo anote |

- **Los últimos cambios de Córdoba no se han corrido con el modelo.** Se comprobaron sobre las respuestas guardadas.
- **El total varía entre corridas** aunque los costos directos coincidan, por gerencia, interventoría y contingente.
  En San Rafael fue de $29.647 a $30.409 millones.
- **El tiempo no es problema.** Una corrida completa tardó de 39 a 113 segundos y ningún paso pasó de 55. En
  producción cada paso tiene 300.
- **El segundo pedido hace falta.** Se usó en 8 de las 16 corridas.

## Las rondas

Costos directos, en millones de pesos. En Córdoba el valor correcto es $7.286.

| Ronda | Proyectos | Resultado | Costo |
|---|---|---|---|
| 1 | Los cuatro, dos veces | Mal Segovia, las dos, y Córdoba, una: $251.677 | US$0,91 |
| 2 | Segovia y Córdoba, dos veces | Segovia bien. Córdoba, $8.366 y $8.344 | US$0,45 |
| 3 | Córdoba, dos veces | Una sin presupuesto y otra de $10.986 | US$0,24 |
| 4 | Córdoba, dos veces | $8.344 y $10.934 | US$0,18 |

Con el código final, las respuestas de la ronda 4 quedan en $8.344, con aviso, y $7.286.

## Qué fallaba y qué se cambió

| Falla | Dónde | Cambio |
|---|---|---|
| Tomó el total de la fila, de cuatro años, como precio de cada licencia | Córdoba | El código saca el unitario de la misma fila |
| Dejó capítulos de obra sin valor y la búsqueda les puso precios de internet, como $37.637 por estuco y pintura | Segovia | Un capítulo global de obra no se busca: se le vuelve a pedir |
| Sumó las dos sedes en la primera y volvió a poner la segunda | Segovia | Si el AIU no cuadra con el del documento, se le vuelve a pedir la obra |
| Puso el paquete y además 25 ítems de otros proveedores | Córdoba | Se detecta por las ofertas que él mismo anotó como parciales |
| Sumó la formación, la plataforma o el transporte que ya trae el paquete | Córdoba | Se quita si el desglose de la oferta lo prueba. Si no, se avisa con el valor |
| El primer intento salió vacío y ganó sobre el segundo, que traía ítems | Córdoba | Un intento con ítems siempre le gana a uno vacío. Era un error del código |

El segundo pedido también empeoraba las cosas: decía «pon cada bien como un ítem», justo lo que lleva a partir un
paquete. Ahora dice que cada bien va una sola vez, en su ítem o dentro del paquete que lo trae.

## La formación repetida: qué no sirvió

1. **Una instrucción.** Hugo escribía en sus observaciones que no la sumaba, y la sumaba.
2. **Un campo en cada ítem** para decir en qué paquete ya venía. En la ronda 3 no quitó nada. Se retiró.
3. **Una pregunta corta y aparte**, con la lista de ítems y sin el expediente (`server/revisar-repetidos.ts`). Con Qwen
   acertaba a veces, y con DeepSeek no quitó nada en la ronda 4. Sigue, como ayuda y no como garantía.
4. **La cuenta del desglose.** Es lo que funciona: si la parte, con una o dos cifras del mismo cuadro, da el precio del
   paquete, está incluida. El código ya hacía esa cuenta, pero solo avisaba.

Queda un caso sin prueba: Hugo pone la formación del ITM y no anota la de Aulas Amigas. Ahí no hay desglose que
comparar, y el equipo decide con el aviso, que da el valor: $1.058.400.000.

## Lo aprendido

- **Que el modelo advierta un error no significa que lo corrija.** Lo que se pueda probar con una cuenta va en código.
- **Un control que quita algo se prueba también con los casos buenos.** La primera versión de la pregunta aparte
  quitaba la retroexcavadora de Santa Rosa. Por eso el paquete tiene que nombrar lo que se quita.
- **Una corrida no basta.** En la primera ronda, Córdoba salió bien una vez y con $251.677 millones la otra.
- **Repetir sobre un presupuesto malo confunde.** Hugo recibe el anterior para reconocer los ítems. Desde la ronda 2,
  cada corrida empezó sin él.
- **Guardar cada respuesta ahorra dinero.** Casi todos los arreglos se comprobaron sobre las guardadas.

## Cómo repetirlo

El armado corre en Inngest dentro de `pnpm dev`, con el proveedor de `.env.local`. Para usar otro sin tocar ese
servidor, un script llama la misma función con un `step` propio que ejecuta cada paso:

1. Comprobar que `DATABASE_URL` sea local y que el proveedor sea el esperado.
2. Copiar la fila de `presupuestos` y dejar en null `presupuesto` y `cronograma`.
3. Pedir la corrida con `solicitarArmado` y pasar su fecha en `event.data.corrida`: sin ella no se guarda.
4. Llamar `armarPresupuestoFn` y guardar el resultado de cada paso, no solo el final.

```bash
tsx scripts/con-entorno.ts .env.local no-produccion env IA_PROVEEDOR=deepinfra BUSCADOR_WEB=searxng tsx --conditions=react-server <script>
```

Las variables van después de `con-entorno.ts`, que pisa las anteriores. El script no quedó en el repositorio. La
corrida envía el texto del expediente a DeepInfra y reemplaza el presupuesto local del proyecto.
