# Agentes de fase con hilos, herramientas y ficha viva

Cada fase (Ideación, Estructuración, Formulación) tiene un agente con un alcance propio: qué
herramientas usa, qué partes de la ficha puede cambiar y qué valida el código antes de aceptar un
cambio. El equipo trabaja con él en hilos, como los proyectos de Claude, y el agente no es
secuencial: busca, consulta, edita un campo o revalida sin rehacer la fase entera.

## Por qué

Hoy la unidad es la corrida, no la ficha. Una `ideacion` es una corrida del pipeline (investigar,
idear, validar), y el perfil y la conversación cuelgan de ella. Un cambio de fondo crea otra corrida
(`basadaEn`) y la conversación sobrevive cosiendo la cadena de versiones. Las capacidades están
repartidas en tres agentes: el ideador investiga, pero solo dentro del pipeline. El del hilo edita la
redacción y, desde el paso 1, busca. Consultas lee la biblioteca y el expediente, pero no cambia nada.

## Diseño

1. **Ficha de la fase como documento versionado.** El perfil MGA (y en Formulación, cada capítulo)
   es del proyecto en esa fase, no de una corrida. Cada cambio es una revisión: campos con su antes y
   después, quién (persona o Hugo), desde qué hilo y mensaje, y si el validador ya lo revisó.
   Generaliza `edicion`, `deshecha` y `camposEditados` de hoy.
2. **Hilos por fase.** Varios por fase. Comparten el conocimiento del proyecto (ficha, expediente,
   biblioteca, informe de investigación y la ficha actual) y cada uno guarda su conversación con las
   partes de cada mensaje (texto, razonamiento y llamadas a herramientas), como `mensajes_chat`.
3. **Un agente por fase = instrucciones + herramientas + alcance**, con el mismo motor (loop de
   herramientas del AI SDK). En Ideación:

   | Tipo | Herramientas |
   |---|---|
   | Leer | ficha, perfil actual, biblioteca, documentos del expediente |
   | Investigar | búsqueda web y lectura de páginas; lo encontrado se suma al informe |
   | Escribir | editar un campo, agregar o quitar un elemento de lista, siempre con fuente si trae cifra |
   | Pesadas | validar (completo o los campos tocados), idear de cero (el pipeline actual), preguntar al equipo |
   | Fuera de alcance | aprobar, cambiar el estado del proyecto, tocar otra fase |

4. **Validación en dos capas.** Por código en cada escritura (esquema del campo según la plantilla,
   `revisarForma`, tabla de territorios, fuente obligatoria): si falla, la herramienta le devuelve el
   error al agente y él corrige en el mismo turno. El validador (modelo) a pedido y siempre antes de
   aprobar: no se aprueba con campos cambiados después del último dictamen sin verlos.
5. **Dónde corre.** Cada turno en Inngest con Realtime, como `conversar-idea`. Un turno por proyecto a
   la vez, aunque lleguen de hilos distintos. Si la ficha cambió desde que el agente la leyó (un
   deshacer, por ejemplo), sus cambios no se guardan y lo dice.

## Pasos

1. **Herramientas en el hilo de ideación.** Hecho: Hugo busca en internet y consulta la biblioteca
   en cualquier turno, guarda lo que hizo en el mensaje y suma lo encontrado al informe (ver
   [Ideación](../producto/ideacion.md#buscar-y-consultar-sin-volver-a-idear)).
2. **Escritura por herramientas.** Hecho: `editarFicha` cambia la ficha con operaciones que el
   código revisa contra la plantilla (también listas, cifras, costo, fuentes, alineación y soportes)
   y `validarFicha` pasa el borrador por el validador (ver
   [Ideación](../producto/ideacion.md#cambiar-la-ficha-desde-el-hilo)). Pendiente: validar solo los
   campos tocados, para que cueste menos que el validador completo.
3. **Hilos de fase.** Hecho: varios hilos de ideación por proyecto, compartidos por el equipo
   (tablas `hilos` y `mensajes_hilo`), cada corrida en el hilo donde se lanzó y todos sobre la misma
   ficha. Los turnos de un proyecto van de a uno y la ficha solo se guarda si nadie la cambió
   mientras Hugo contestaba (ver [Ideación](../producto/ideacion.md#varios-hilos-una-ficha)).
   Pendiente: la ficha como documento versionado aparte de la corrida, con sus revisiones, y el
   pipeline de ideación como herramienta que Hugo llama desde el hilo. Hoy la ficha sigue en la
   última versión de `ideaciones` y otra versión se lanza con un ajuste.
4. **Formulación y Estructuración con el mismo motor.** Hecho: los dos agentes son hilos como el
   del ideador, con internet, biblioteca, expediente, calculadora, respuestas sugeridas y Detener,
   y Hugo lanza desde el hilo la evaluación, el presupuesto o la redacción (ver [Agentes de
   Estructuración y Formulación](../producto/agentes-de-fase.md)). También hecho: Hugo cambia un
   capítulo en su sitio y corrige el resultado de un requisito, con deshacer, y al editar o deshacer un
   capítulo se revalida el documento completo y se vuelve a armar el PDF. Queda medir la
   validación parcial y reevaluar un requisito con el evaluador sin repetir la evaluación completa.
   Ver [diagnóstico y próximos casos de referencia](2026-12-calidad-agentes-proyectos.md).

## Decidido

- Los hilos son compartidos por el equipo, no de cada persona: la ficha es de todos y la
  trazabilidad importa.

## Por decidir

- Si Consultas queda como el chat de solo lectura entre fases o se disuelve en los hilos de fase.
- En Ideación, si conviene validar automáticamente después de cada edición o seguir a pedido.
