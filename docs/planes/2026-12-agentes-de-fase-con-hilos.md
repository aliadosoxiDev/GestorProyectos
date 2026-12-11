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
5. **Dónde corre.** Cada turno en Inngest con Realtime, como `conversar-idea`. Un turno por hilo a la
   vez. Si dos hilos tocan el mismo campo, gana la versión: editar falla si el campo cambió desde que
   el agente lo leyó.

## Pasos

1. **Herramientas en el hilo de ideación.** Hecho: Hugo busca en internet y consulta la biblioteca
   en cualquier turno, guarda lo que hizo en el mensaje y suma lo encontrado al informe (ver
   [Ideación](../producto/ideacion.md#buscar-y-consultar-sin-volver-a-idear)).
2. **Escritura por herramientas.** Hecho: `editarFicha` cambia la ficha con operaciones que el
   código revisa contra la plantilla (también listas, cifras, costo, fuentes, alineación y soportes)
   y `validarFicha` pasa el borrador por el validador (ver
   [Ideación](../producto/ideacion.md#cambiar-la-ficha-desde-el-hilo)). Pendiente: validar solo los
   campos tocados, para que cueste menos que el validador completo.
3. **Hilos y ficha versionada independientes de la corrida.** Tablas de hilos de fase, sus mensajes
   y las revisiones de la ficha. El pipeline de ideación pasa a ser una herramienta.
4. **Formulación y Estructuración con el mismo motor**: editar un capítulo, revalidar uno solo,
   reevaluar un requisito.

## Por decidir

- Si los hilos son compartidos por el equipo o de cada persona. La recomendación es compartidos: la
  ficha es de todos y la trazabilidad importa.
- Si Consultas queda como el chat de solo lectura entre fases o se disuelve en los hilos de fase.
- Si el validador corre después de cada edición o a pedido. La recomendación es a pedido, con la
  regla obligatoria antes de aprobar.
