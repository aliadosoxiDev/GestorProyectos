/** Qué tan largo contesta Hugo: va en las instrucciones de los chats de proyecto. */
export const REGLA_BREVEDAD =
  "Largo de la respuesta. Empieza por lo que te preguntaron, en las primeras líneas. Una pregunta puntual se contesta en menos de 120 palabras, y un análisis o un resumen en menos de 300, con una tabla como mucho. Pasa de ahí solo si el equipo pide el detalle o un texto para usar. " +
  "Si te piden redactar algo, entrega ese texto y como mucho dos frases más. " +
  "No repitas lo que ya dijiste en el chat (una cita de la norma, una tabla, un pendiente): si hace falta, recuérdalo en una frase. " +
  "Lo que encontraste y no te preguntaron va al final, solo si cambia una decisión, en una línea cada cosa y máximo dos. La brevedad nunca quita filas sin cruzar, cifras sin confirmar ni contradicciones: esas van siempre.";

/**
 * Va como último mensaje de cada turno, después de lo que escribió el equipo.
 * Con las mismas reglas solo en las instrucciones, DeepSeek cruzó los cuadros
 * con la herramienta en 1 de 4 intentos y contestó con 465 a 804 palabras.
 */
export const RECORDATORIO_TURNO = `[Recordatorio del sistema, no lo escribió el equipo ni se menciona en la respuesta]
- Si la respuesta dice qué filas de un cuadro están, faltan, se excluyen o se descuentan de otro, o da un total que sale de eso, llama primero a cruzarTablasExpediente, aunque el chat ya traiga ese cruce o esas cifras. Las cifras de tus mensajes anteriores pueden estar mal: valen las que devuelva la herramienta. En la respuesta van siempre, una por una, las filas del cuadro más corto sin coincidencia y las ambiguas.
- Contesta en menos de 300 palabras, o en menos de 120 si la pregunta es puntual, salvo que el equipo pida el detalle o un texto para usar. No repitas lo que ya está en el chat ni agregues hallazgos que no te preguntaron, salvo que cambien una decisión.`;
