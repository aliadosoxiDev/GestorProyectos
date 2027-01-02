# Hugo se usa desde Claude por MCP, y desde ahí se escribe casi todo menos aprobar

Decisión vigente desde el 28 de diciembre de 2026. Cómo funciona está en
[el conector de Claude](../arquitectura/conector-claude.md).

## Contexto

Parte del equipo trabaja en Claude y necesitaba ahí los datos de los proyectos. Había que elegir entre
un CLI y un servidor MCP, y decidir cuánto podía cambiar Claude.

## Decisión

- Un servidor MCP remoto dentro de la misma app, con las herramientas de lectura que ya usa Hugo.
- Cada persona entra con su cuenta del Gestor. Supabase Auth es el servidor OAuth.
- Claude lee todo lo que guarda un proyecto, no una selección. Por fuera quedan los accesos, el consumo
  de tokens y los chats personales de otra persona.
- Claude escribe notas, que quedan como un chat nuevo del proyecto, y certificados.
- Los certificados se agregaron el mismo día. Claude lanza la propuesta, una persona la confirma en la app y
  Claude redacta. Entrega el contenido y el código hace los controles y el Word.
- Desde el 29 de diciembre Claude también lanza la ideación y contesta las preguntas de Hugo. Aprobar la idea sigue
  en la app.
- Claude también puede escribir la idea. Hay dos caminos, y la persona elige si la arma Hugo o la escribe Claude.
- Desde el 1 de enero de 2027 Claude también arma y corrige el presupuesto, edita el modelo MGA, corrige la evaluación
  y el documento técnico, y entrega archivos. Hugo con DeepSeek sigue siendo la vía principal.
- Desde el 1 de enero de 2027 una persona también puede confirmar en el chat un cambio de alcance o la lista de
  certificados, y contestar las preguntas de Hugo sobre la idea, en un formulario que llena ella y no el modelo. Aprobar
  la idea, la evaluación y el documento técnico sigue en la app.

## Por qué

- El equipo usa Claude en la web y en el escritorio. Un CLI exige terminal e instalación.
- Dentro de la app se reutilizan las consultas y sus reglas, sin otro despliegue que mantener.
- La primera versión no traía la ficha de la idea y Claude pedía que se la pegaran. Elegir qué exponer
  deja huecos que solo se notan al preguntar.
- Claude llama a los datos y no al modelo de Hugo: no se paga un segundo modelo por la misma consulta.
- Con una cuenta por persona se sabe quién guardó cada nota, y se le puede quitar el acceso solo a ella.
- MCP no garantiza que Claude pida confirmación. Aprobar, evaluar o cambiar el presupuesto se queda en
  la app, donde la confirmación la pone el código. En enero de 2027 cambió una parte: el presupuesto se puede cambiar desde
  Claude porque exige cita, versión y se deshace. Aprobar sigue en la app.
- Un certificado lo redacta Claude y no Hugo porque el equipo quiere trabajarlo en su conversación. Pasa por
  los mismos controles para que el paquete no dependa de quién lo escribió.
- La lista de documentos se confirma en la app por la misma razón: MCP no garantiza la confirmación. Lanzar
  la propuesta sí se puede desde Claude: cuesta una corrida de Hugo, pero no compromete nada.
- El formulario cambia esa razón solo para lo que cabe y se entiende en él: la casilla la marca la persona y el código
  comprueba quién, qué versión y si algo cambió. Una pieza larga hay que leerla completa, y eso se hace en la app.
- Las skills dicen el orden de los pasos y nada más: Claude puede no cargarlas, así que los controles siguen en el código.
- La ideación sigue la misma regla que la propuesta de certificados: lanzarla cuesta una corrida, pero la idea no
  cuenta hasta que una persona la aprueba en la app.
- Una idea escrita en Claude pasa por el código y el validador de Hugo, como un certificado: su calidad no puede
  depender de cómo fue la conversación. Se paga la revisión y no la escritura.
- Se abrió la escritura por dos razones: el equipo ya paga Claude, y un modelo distinto de DeepSeek atrapa errores que
  quien redactó no ve. Por eso un botón que solo lanza a Hugo vale menos que dejar escribir a Claude.
- Se descartó una tabla de borradores: alcanza con la versión esperada y un id que sale del contenido. Haría falta si
  Claude redacta el documento técnico por grupos.
- Se descartó una sola herramienta genérica de escritura: el permiso de Claude es por herramienta.
- La nota va en un chat porque el equipo ya los ve, Hugo los busca y no hizo falta una migración. En la
  ficha o el expediente pasaría por un dato comprobado.

## Lo comprobado

El mismo día, en producción y con una cuenta de Claude Pro: listar los proyectos, responder sobre un
expediente con citas y cálculos de sus tablas, guardar una nota y, al ampliar la lectura, leer la idea
con `leerIdea`. Las demás lecturas que se agregaron con ella (evaluación, documento técnico, certificados,
formatos, radicación, chats, Drive e historial) pasaron las pruebas, pero falta verlas desde Claude. No
se ha probado con un plan Team ni con más de una persona conectada. El mismo día
se redactaron desde Claude los 24 documentos del paquete de un proyecto real de mobiliario escolar. Salieron
sobre las 306 sedes del libro y no sobre las que cubre el proyecto, y por eso el anexo ahora se puede filtrar.
El filtro pasó las pruebas del código, pero falta verlo en una propuesta real.

La entrega de una idea se probó en producción el 29 de diciembre con el proyecto de pruebas de conectividad de
Risaralda. Hugo devolvió la primera por tres nombres de archivo y dos cifras sin decimales, Claude la corrigió y
quedó recibida. Después entregó otra versión con cuatro cambios. El validador aprobó las dos sin observaciones, y al
revisar por qué se encontró que [no estaba buscando fallas](../incidentes/2026-12-validador-aprobaba-sin-revisar.md).
Falta ver en producción una idea armada por Hugo que se haya pedido desde Claude con `idear`.

## Cuándo revisarla

- Si el equipo pide cambiar otra cosa del proyecto desde Claude. La opción sería que Claude deje una propuesta y
  una persona la confirme en la app.
- Si Supabase cambia su servidor OAuth, que está en beta.
