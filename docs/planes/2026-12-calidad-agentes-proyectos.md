# Calidad de los agentes de creación de proyectos

Revisión del 15 de diciembre de 2026. **Para retomar, empezar por los casos de referencia**
del apartado siguiente. La pregunta pendiente es si Hugo toma decisiones correctas y conserva
los mismos datos entre Ideación, Estructuración y Formulación al cambiar de modelo, instrucciones
o herramientas.

## Primera tarea pendiente

Crear un conjunto pequeño de proyectos sintéticos o anonimizados con resultados esperados revisados
por el equipo. Empezar con un expediente base y variantes que cambien una sola condición.
La tabla propone casos, todavía sin implementar.

| Caso | Qué comprobar |
|---|---|
| Expediente completo | El veredicto esperado se apoya en el documento correcto. Población, costo y duración coinciden en ficha, presupuesto y documento técnico. |
| Se retira un soporte obligatorio | El requisito deja de figurar como cumplido y se identifica qué falta. |
| Cita literal de otra sede | Se detecta que la cita existe pero no demuestra el requisito de la sede evaluada. |
| Se cambia una cifra en un capítulo | El validador detecta la contradicción con el presupuesto. El dictamen viejo deja de servir para aprobar. |
| Se deshace el cambio mientras corre la validación | El resultado tardío se descarta. Solo se puede aprobar la edición vigente con su PDF y dictamen. |

Para cada caso, guardar entradas, resultado esperado por requisito, evidencia válida, cifras clave y
errores que impedirían aceptar el resultado. Separar las comprobaciones automáticas de los juicios
de pertinencia que requieren revisión humana. Evitar guardar expedientes reales en Git.

**Criterio de cierre propuesto.** Poder ejecutar los mismos casos antes y después de un cambio y
ver por caso qué empeoró, mejoró o sigue sin evaluarse. Registrar versión del código, modelo,
configuración, aciertos sobre el total, falsos cumplimientos, contradicciones omitidas, tokens y
duración. Repetir las corridas con modelo para distinguir variación de regresión. Mantener las
pruebas sin proveedor en la suite habitual y las llamadas con costo en una ejecución explícita.

## Qué reutilizar

- Los [agentes de fase](../producto/agentes-de-fase.md) tienen herramientas acotadas, cambios
  reversibles y revisión humana. [Ideación](../producto/ideacion.md) y
  [Formulación](../producto/formulacion.md) separan redacción y validación. Mantener esa separación
  al evaluar quién introdujo un error y quién debía detectarlo.
- Inngest permite reintentar pasos y Langfuse seguir las llamadas. Usar las trazas para investigar
  fallos sin incorporar datos sensibles al informe compartido.
- `pnpm eval:recuperacion` mide búsqueda en biblioteca. `pnpm eval:investigacion` admite hallazgos
  esperados. `pnpm eval:estabilidad` permite retirar documentos en memoria y comparar veredictos
  entre corridas. Consultar `scripts/evaluar-investigacion.ts` y `scripts/evaluar-estabilidad.ts`
  antes de crear otro ejecutor. Un veredicto repetible también puede ser incorrecto, de ahí la
  necesidad de contrastarlo con una respuesta revisada por el equipo.

## Controles implementados y límites

- `7018bfb` vinculó la aprobación a la edición vista y añadió el cotejo literal de soportes
  leídos en el turno al corregir requisitos. `no_cumple` admite ausencia de soporte.
  `src/features/agentes/domain/soportes.ts` verifica la coincidencia textual. La pertinencia de la
  cita sigue a cargo del equipo. Corregir un requisito deja intactos el resumen, riesgos y carta.
  El cotejo tolera ligaduras, guiones de fin de línea y comillas tipográficas del texto extraído,
  y el error dice qué cita falló para que Hugo la corrija sin adivinar.
- `974c8f1` añadió revalidación completa tras editar o deshacer capítulos. Se eligió revisar el
  documento entero porque una cifra puede contradecir otro capítulo. Agrupar cambios y reutilizar
  el dictamen al reintentar el PDF reduce llamadas. El dictamen guarda una huella del contenido:
  si deshacer devuelve el documento al contenido del último dictamen, se reutiliza sin llamar al
  validador. La aprobación exige coincidencia de edición,
  dictamen y PDF. La persona conserva la decisión incluso con observaciones graves.
- El disparador es la edición del capítulo desde el hilo. Cambiar un insumo externo por sí solo
  no dispara esta revalidación. Los dictámenes sin marca cubren solo la redacción original.
  Si un PDF ya fue recompilado y falta el dictamen vigente, usar **Solicitar validación y PDF**.
- Al cierre de `974c8f1`, `pnpm quality` pasó con 904 pruebas y una omitida, y `pnpm test:db`
  pasó con 131. Quedó sin probar el flujo completo con proveedor real, Inngest y compilador.
  Verificar en desarrollo una edición, un deshacer y un fallo de compilación con reintento.

## Después de establecer la línea base

1. Proponer un registro de hechos compartido entre fases. Empezar con población, costo y duración,
   su fuente, unidad, versión y estado de confirmación. Definir qué resultados pierden vigencia
   al cambiar cada dato y cómo resolver fuentes contradictorias.
2. Reevaluar un requisito con el evaluador independiente y revisar qué resúmenes, riesgos y cartas
   se deben actualizar. Medir los falsos cumplimientos con los casos de soporte ausente e irrelevante.
3. Comparar la validación completa con una dirigida a capítulos y dependencias. Adoptar la parcial
   solo si conserva la detección de contradicciones y reduce costo o tiempo. Ver el
   [plan de hilos y herramientas](2026-12-agentes-de-fase-con-hilos.md).
