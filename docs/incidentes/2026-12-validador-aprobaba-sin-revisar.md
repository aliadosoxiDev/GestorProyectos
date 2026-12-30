# El validador de ideas aprobaba en segundos sin buscar fallas

**Fecha:** encontrado el 2026-12-29 al mirar en Langfuse una idea escrita en Claude
**Entorno:** producción (DeepSeek V4.1 Flash 1214 en DeepInfra)
**Impacto:** las ideas validadas desde el 2026-12-23. Casi todas pasaron con cero o una observación.

## Síntoma

El validador leyó 149.000 tokens y contestó en 4,9 segundos «sin observaciones». Dio por respaldadas cifras que
el cotejo había encontrado dentro de nombres de archivo y huellas SHA.

## Causa

1. **La salida no lo obligaba a mirar.** Había un campo por causa y por efecto, y una sola lista libre para todo lo
   demás. DeepSeek, sin razonar, llenaba lo primero y dejaba la lista vacía. Hasta la mañana del 23 hacía de 3 a 8
   observaciones por idea. Bajaron el mismo día que cambió la salida (`52a138b0`). No se probó si fue por eso.
2. **El cotejo tomaba por cantidad cualquier número.** El 124 de `S124_SE SAN ROQUE`, el 655 de `D0655` y el 992
   de `3cb992b95a` respaldaron 124 sedes, 655 equipos y 992 terminales.
3. **Una cuenta respaldaba aunque sus números no tuvieran origen.** `12496-93` daba 12.403 y con eso bastaba.

## Lo que se midió

Con las entradas reales de Langfuse y una copia de una idea con fallas puestas a propósito: un daño que el
expediente no prueba, un objetivo ajeno, salarios e internet de hogares, doce municipios como ZOMAC y PDET, un riesgo
del proyecto como efecto y el soporte de afectación quitado.

| Salida | Falla de territorio | Pago no financiable | Notas |
|---|---|---|---|
| La que había | 0 de 3 | 0 de 3 | La idea pasó en 2 de 3 |
| Resumen al final, lo demás igual | 0 de 1 | 0 de 1 | Pasó |
| Razonando, 32.000 tokens | 1 de 3 | 1 de 3 | Pasó en una y otra se cortó. Con la idea buena se cortaron 2 de 3 |
| Siete puntos con razón y fallas | 8 de 8 | 7 de 8 | Nunca pasó |

Con dos ideas que se tenían por buenas, los siete puntos no hicieron ninguna observación en 16 corridas. En una
tercera encontraron en 3 de 8 un error real: 359 sedes de tres entidades territoriales atribuidas a doce municipios.

## Solución

- `salidaValidadorSchema` pide los siete puntos, cada uno con su razón antes de sus fallas, y el resumen al final.
- El cotejo ignora los números dentro de códigos y revisa de dónde salen los de cada cuenta.
- El código revisa que una idea de Reconstrucción pida la acreditación de la afectación. El modelo elegía siempre
  otro soporte parecido.

## Lo que queda abierto

- Un número corto todavía coincide por azar: hay una sede con 124 estudiantes, y eso respalda «124 sedes».
- No siempre ve lo mismo: el error de las 359 sedes salió en 3 de 8 corridas.
- Las cuentas guardadas antes de este cambio no dicen de dónde salen sus números y siguen valiendo.
- No se probó Claude como validador ni se revisó si al validador del documento técnico le pasa lo mismo.

## Lo que enseñó

- **Un dictamen sin observaciones se prueba con una idea mala.** Las fichas buenas pasaban igual con un validador
  que no miraba.
- **Lo que no tiene su campo no se revisa.** Una lista opcional se queda vacía.
