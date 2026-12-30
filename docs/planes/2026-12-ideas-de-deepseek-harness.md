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
- **Guías que se abren cuando hacen falta.** Las instrucciones y las herramientas fijas son el 69 % de la
  primera petición, pero sacarlas casi no ahorra. Demora de la primera palabra con DeepSeek 1214 en
  DeepInfra, mediana de cinco peticiones de Estructuración, el 30 de diciembre de 2026:

  | Petición | Tokens | Sin caché | Con caché |
  |---|---|---|---|
  | Completa | 69.500 | 1,2 s | 0,7 s |
  | Sin documentos, LaTeX, simulador ni cotización | 54.300 | 1,0 s | 0,6 s |
  | Además sin el modelo MGA | 43.300 | 0,9 s | 0,5 s |

  Abrir una guía cuesta un paso más, y un paso tarda unos 4 segundos. El ahorro en dinero es de menos
  de 0,3 centavos de dólar por turno. Se reconsidera si `pnpm eval:chat` muestra que Hugo se confunde
  por tener tantas instrucciones, o si se cambia a un proveedor sin caché. Lo que no se midió es si
  con menos instrucciones contesta mejor.

## Lo que falta, en orden

Nada de esto está aprobado todavía.

1. **Lista de pendientes por turno**, para los pedidos con varias partes.
2. **Código que llama herramientas**, para hacer varias consultas en un solo paso.

## Por comprobar

- **Otro expediente.** La medición es del mismo proyecto donde se encontraron los fallos.

Ya se revisó que el fallo de los `null` no dañó datos en producción. El 30 de diciembre de 2026 había un
solo modelo MGA, en su versión 1, y ningún mensaje de Hugo lo había cambiado.
