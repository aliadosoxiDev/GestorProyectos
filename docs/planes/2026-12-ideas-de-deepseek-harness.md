# Ideas de DeepSeek Harness para Hugo

El 30 de diciembre de 2026 se comparó a Hugo con
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), porque en producción usa un
modelo de DeepSeek. Se tomaron ideas de diseño. No se copió código ni se agregó como dependencia: es
un harness para programar y no conoce el modelo MGA ni los expedientes.

## Lo que ya está

Cómo funciona hoy está en
[Los agentes](../arquitectura/agentes.md#cómo-se-le-facilita-usarlas-bien), y cuánto mejoró, en
[la guía del eval](../operaciones/eval-chat.md#los-casos).

- **Un control común para todas las herramientas.** Del harness salen el paso único por el que cruza
  cada llamada, el tiempo límite, los errores uniformes y el aviso por repetir la misma llamada. El
  aviso por tres fallos seguidos es nuestro.
- **Herramientas más difíciles de usar mal.** Los cambios concretos salieron de los fallos de Hugo en
  las trazas y en la medición, no del harness.

## Lo que se descartó

- **Guardar aparte los resultados largos.** De unos 5.900 en las trazas locales, uno pasó de 50.000
  caracteres. Se reconsidera si una herramienta nueva devuelve textos largos sin entregarlos por tramos.
- **Subagentes.** Sigue vigente
  [un solo agente con flujos durables](../decisiones/2026-12-un-agente-con-flujos-durables.md).

## Lo que falta, en orden

Nada de esto está aprobado todavía.

1. **Guías que se abren cuando hacen falta.** En Estructuración, las 42 herramientas (103.000
   caracteres de esquemas) y las instrucciones (56.000) sumaban el 69 % de la primera petición, medido
   antes de los cambios de ese día. Hay que cuidar la caché: si las herramientas o las instrucciones
   cambian a mitad del turno, se pierde lo ya guardado.
2. **Lista de pendientes por turno**, para los pedidos con varias partes.
3. **Código que llama herramientas**, para hacer varias consultas en un solo paso.

## Por comprobar

- **Datos borrados en producción.** Hasta ese día, un `null` de DeepSeek al cambiar un producto podía
  quitarle el código DNP, la unidad o el componente del presupuesto. Falta revisar si le pasó a algún
  proyecto. El historial decía «le quitó el código DNP», pero no nombraba la unidad ni el componente:
  para esos hay que comparar versiones del modelo.
- **Otro expediente.** La medición es del mismo proyecto donde se encontraron los fallos.
