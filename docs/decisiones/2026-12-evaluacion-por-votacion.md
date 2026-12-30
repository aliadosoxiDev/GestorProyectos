# Evaluación por votación de tres corridas

**Fecha:** diciembre de 2026.

## Contexto

El mismo expediente, con el mismo modelo y la misma entrada byte a byte, dio 67 %, 73 % y 86 % de
cumplimiento en evaluaciones seguidas (trazas de Langfuse del 5 de diciembre de 2026, worker local
con Qwen4-35B-A3B Q4). Cinco de dieciséis requisitos cambiaban de veredicto y los riesgos variaban
de tema y de número entre corridas.

Hubo tres causas:

1. El worker usaba su temperatura por defecto. Con `temperature: 0` los veredictos mejoraron
   (tres requisitos de veintidós cambiaban, cada uno en una de cuatro corridas), pero no quedaron
   fijos: el motor no es determinista ni con temperatura 0, y en una salida de 7.000 tokens una
   diferencia mínima al principio cambia el resto.
2. El proyecto estaba registrado en prefactibilidad y el expediente era de factibilidad. Cada
   corrida resolvía el desfase a su manera.
3. Con pocos requisitos aplicables, cada uno pesa más de 5 puntos del porcentaje: un solo
   cambio de "cumple" a "parcial" se nota mucho.

## Decisión

- **Tres corridas por evaluación** (`CORRIDAS_POR_EVALUACION` en
  `src/features/evaluaciones/domain/consolidar.ts`). La primera escribe el caché de prompts y las otras
  dos lo leen en paralelo. Cada requisito queda con el veredicto de la mayoría y, en un empate, con
  el más exigente. Los votos y lo que dijeron las corridas que no coincidieron se guardan en
  `resultados_requisito` (`votos`, `discrepancias`), y la app marca esos requisitos como "sin
  consenso" para revisarlos a mano.
- **Riesgos anclados a un requisito**, con severidad (alta, media, baja). Un riesgo se conserva
  si la mayoría de corridas señaló uno sobre el mismo requisito, y se descartan los de requisitos
  que no aplican. El resumen y la carta salen de la corrida que más coincide con el resultado
  consolidado.
- **Muestreo fijo con el worker local** (`muestreoDeterminista` en `src/lib/ai/models.ts`). Con
  Claude no se envía: los modelos con `effort` pueden rechazar los parámetros de muestreo. Con DeepSeek también se
  envía, salvo en los reintentos de una corrida, que van con el muestreo del proveedor para no repetir el mismo fallo.
- **Una corrida casi vacía no cuenta** (desde el 2026-12-29). Si deja sin evaluar la mitad o más de los requisitos,
  `evaluarExpediente` falla e Inngest la repite. Antes se guardaba una evaluación sin veredictos.
- **Máximo 10 soportes citados por requisito** (`MAX_SOPORTES`). DeepSeek enumeraba más de 100 fichas y a veces repetía
  la lista hasta agotar la salida. Es una instrucción, el código no recorta. Un requisito que se apoya en más
  documentos no los nombra todos, y si cambia uno sin citar, el aviso del expediente puede no señalarlo.
- **Una regla única para el desfase de fase u opción** en las instrucciones del evaluador: se
  evalúa contra el catálogo registrado, el soporte de la otra fase queda "parcial" y el desfase
  es el primer riesgo.
- **No se reevalúa lo que no cambió.** Cada evaluación guarda una huella (`huella` en
  `evaluaciones`, calculada en `src/features/evaluaciones/server/huella.ts`) de todo lo que lee el
  agente: modelo, instrucciones, esquema de salida, biblioteca de referencia, catálogo, datos del
  proyecto, el SHA-256 de cada documento y el texto del presupuesto y el cronograma de
  Estructuración, que cambia si el equipo corrige una cifra, y el alcance confirmado, si lo hay. Si "Volver a evaluar" llega con la misma huella que la
  última evaluación terminada, no se repite: el resultado vigente ya es el de ese expediente. La
  persona puede forzarla. Es la misma idea de Licitarus (`ANALISIS_ETAPA2_REUSA`): sin ella, el
  veredicto cambia en silencio aunque nada haya cambiado.

Costo: tres veces la salida del modelo. La entrada de la segunda y la tercera corrida sale del
caché. Con el worker local, una evaluación tarda unos 6 minutos en vez de 2.

## Cómo medir

`pnpm eval:estabilidad <proyectoId> --n 5 --votacion 3` evalúa el proyecto cinco veces, cada vez
con tres corridas consolidadas como en la app, sin escribir en la base de datos. Reporta los
requisitos que cambian, el rango del porcentaje y en cuántas evaluaciones aparece cada riesgo.
Con `--votacion 1` mide una corrida suelta. Conviene correrlo antes y después de cambiar el
prompt, el catálogo o el modelo, y una vez con Claude, que es el modelo de producción.

## Lo que mostró la primera medición

Cinco evaluaciones de tres corridas (5 de diciembre de 2026, worker local): 20 de 22 requisitos
estables y los mismos dos riesgos en las cinco, pero el porcentaje siguió entre 78 % y 89 %. La
causa fue un solo requisito (OXIR-12E) que salía "parcial" en 6 de 15 corridas: la votación no
estabiliza un veredicto que el modelo da casi a la mitad. Esas corridas aplicaban exigencias de
otra tipología de la línea (precios de obra pública, Acuerdo Marco, aval del operador de servicio)
o de la opción Convenio a un proyecto TIC por Fiducia. Se corrigió en las instrucciones y en la
descripción del requisito. Un requisito que sigue sin consenso suele ser un criterio ambiguo del
catálogo, no un problema de la votación.
