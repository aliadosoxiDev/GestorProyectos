# Alcance vigente: lo que decidió el equipo manda sobre los documentos viejos

La fase 1 y casi toda la fase 2 están hechas, con lo pendiente marcado como «Falta», y se describen en
[alcance](../producto/alcance.md) y [certificados](../producto/certificados.md). La fase 3 no está en el código.

## Cómo retomar

1. El equipo carga muebles y conectividad en el alcance de Risaralda TIC.
2. Con eso, recorrer en local y con DeepSeek la cadena completa: idea nueva, presupuesto, modelo MGA y documento
   técnico. Cada parte se probó por separado y ningún documento de prueba pasó el validador.
3. El equipo rehace en producción lo que tenga aviso, empezando por la idea. Hasta el 2026-12-29 no se ha comprobado
   ahí ninguna corrida con estos cambios.

## El problema

Hugo no distingue entre lo que dicen los documentos y lo que decidió el equipo. En la dotación TIC de
Risaralda (ID MGA 1897046) el equipo sacó a Balboa y una sede de La Virginia, y ajustó cantidades
trabajando en Claude. El 28 de diciembre se comprobó en producción:

| Dato | Ficha e idea en Hugo | Contexto que subió el equipo |
|---|---|---|
| Municipios | 12 | 11 |
| Sedes con computadores | 176 | 175 |
| Equipos | 2.300 | 2.294 |
| Sedes con conectividad | 306 | 273, por confirmar |

- La mayoría de los documentos del Drive son anteriores y traen las 306 sedes. Son la prueba de cada
  sede, pero ya no dicen qué cubre el proyecto.
- La regla de la memoria (`REGLAS_MEMORIA`, en `src/features/conversaciones/server/memoria.ts`) hace
  prevalecer la ficha y el expediente. Una nota guardada desde Claude no cambia la ficha.
- Rehacer la idea no corrige los municipios ni la necesidad de la ficha.
- El anexo de certificados ya filtra sedes, pero ese filtro vive solo en su propuesta.

## Qué se construye

1. **Alcance vigente por proyecto.** La lista de sedes o activos por código (DANE en educación), con
   municipio, componente, cantidad, concepto y soporte, y si está dentro o fuera. Un dato sin confirmar
   se guarda como tal.
2. **Registro de decisiones.** Qué cambió, por qué, quién lo confirmó, cuándo y de dónde salió. No se
   borra: una decisión nueva reemplaza a la anterior.
3. **Una regla para Hugo.** El alcance dice qué cubre el proyecto. Los documentos dicen qué está
   probado. Si se contradicen, Hugo usa el alcance y lo avisa.

## Fases

### Fase 1: guardar y proponer (hecha)

- Tablas del alcance y de las decisiones, y una feature propia.
- Hugo propone cambios desde el chat, y Claude desde el conector. Los dos dejan una propuesta: nada
  cambia hasta que una persona la confirma en la app.
- Un Excel nuevo se compara por código contra el alcance y el código calcula la diferencia: entran,
  salen, cambian de concepto o de cantidad. El modelo solo dice qué columna es cada dato.
- Los municipios de la ficha se corrigen con la misma confirmación.

### Fase 2: que todo lo use

- Hecho: el anexo de certificados y sus tablas salen del alcance y no de un filtro escrito en las indicaciones.
- Hecho: al cambiar el alcance se marca lo que se hizo con el anterior. No se rehace solo.
- Hecho: la idea se rehace con el alcance, y el código revisa que traiga sus totales. Se probó con una
  corrida completa de DeepSeek en local.
- Hecho: el presupuesto y la MGA toman sus cantidades y metas del alcance al volver a armarlos.
- Hecho: el documento técnico y los formatos reciben el alcance al volver a hacerlos.
- Hecho: en cada pieza, el aviso con lo que cambió y los botones para actualizarla o darla por revisada.
- Hecho: el simulador del chat cotiza con las sedes y cantidades del alcance. Probado con Qwen y DeepSeek.
- Probado el 2026-12-29 con DeepSeek, en local y sin guardar: el presupuesto tomó 1.517 y 649 computadores del
  alcance en las propuestas revisadas, y dos certificados salieron con sus 161 sedes.
- Hecho: el documento técnico respeta el alcance. El 2026-12-29 una prueba escribió «306 sedes» 25 veces y nunca 161.
  Se repitió con DeepSeek y sus dos rondas, en local y con un presupuesto de prueba. Antes del arreglo el documento
  final traía cifras viejas en 6 capítulos con los insumos viejos y en 8 con los insumos al día. Después, en ninguno
  de los cuatro documentos finales. Lo que viene del modelo MGA se avisa y no deja aprobar.
- Falta: ninguno de esos documentos pasó el validador. Sus observaciones graves son sobre todo de la conectividad, los
  muebles y el diplomado, que están en la idea y no en el alcance ni en el presupuesto de prueba. Hay que repetirla con
  el alcance completo y un presupuesto real.
- Hecho: la idea ya no cuenta en sus causas que el diagnóstico se hizo sobre «306 sedes del alcance anterior». Con
  DeepSeek en local, 4 de 4 ideas completas quedaron limpias y con los componentes por confirmar. En 2 lo corrigió la
  reescritura de esos campos, y también en 4 de 4 intentos sobre la idea vieja. No se armó el modelo MGA con ellas.
- Falta: antes de los ajustes finales, 1 de 5 ideas se cortó por llegar al máximo de respuesta. Esa corrida falla y el equipo la relanza.
- Hecho: DeepSeek a veces no entrega todos los capítulos de un grupo. En 3 de los 8 documentos que llegaron a la segunda
  ronda faltaron uno o dos al final. Ahora se piden hasta dos veces más los que faltan. Con un solo
  intento, en 18 redacciones se omitieron en 3 y se completaron 2.
- Hecho: la evaluación de requisitos y `queFalta` leen el alcance. Se comparó con DeepSeek en local, sin guardar. Sin el
  alcance escribía 306 sedes y 12 municipios, y una vez pidió devolver Balboa a la ficha. Con él, la carta lleva las
  cifras vigentes y los veredictos varían entre corridas lo mismo que antes. La primera versión del texto dejaba la
  evaluación sin veredictos: ahora la tarea enumera los requisitos y una corrida así falla y se repite.
- Hecho: se repitió por lotes, como lo lee producción (47 lotes, sin fallos de lectura). De 12 dictámenes fallaron 2: uno
  vacío y uno que repitió una lista de fichas hasta el máximo de salida. Desde que cada requisito cita como mucho 10
  soportes (`MAX_SOPORTES`), salieron 16 de 16. En uno de los 16 la carta todavía dice «12 municipios».
- Falta: en la base local, el alcance de Risaralda TIC solo tiene computadores. El equipo debe cargar muebles y
  conectividad, sin que vuelvan a entrar las sedes que salieron.
- Falta probar los formatos dentro de la app y los botones del aviso.
- Falta: un documento se puede marcar como antecedente: se busca en él, pero no es fuente de cifras.

### Fase 3: varios proyectos de un mismo expediente

- Cruce por código y tipo de bien entre proyectos, para no financiar lo mismo dos veces. Hoy la
  dotación TIC y la de mobiliario de Risaralda comparten sedes, y los muebles de carga aparecen en las dos.
- Compartir una carpeta entre proyectos se decide después: con alcances separados, repetir los
  documentos es ruido, pero no cambia las cifras.

## Decidido

- **Quién confirma.** Cualquiera del equipo, con su nombre en el registro.

- **Las cantidades que el equipo corrigió en el presupuesto.** Si el alcance cambió después, va la del alcance y la
  del equipo queda al lado para recuperarla. Si la corrección es posterior, se respeta y se avisa.

## Por decidir

- **Balboa en mobiliario.** Salió de TIC porque ya estaba dotado. Falta saber si también sale del otro.

## Cómo se sabe que funciona

Con el contexto y el Excel de verificación de Risaralda, Hugo debe responder 11 municipios, 175 sedes
con computadores y 2.294 equipos aunque los documentos digan 12, 176 y 2.300. También con DeepSeek, que
es el modelo de producción.

El 28 de diciembre pasó en local con DeepSeek V4.1, en los chats de Ideación: el alcance se armó con los dos
listados del expediente, se sacaron Balboa y la sede de La Virginia, y Hugo respondió las tres cifras.
Ese día también salieron de ahí los certificados: anexo de 175 sedes en 11 municipios, y una solicitud de
cotización con 1.600 equipos de escritorio en 37 sedes y 694 portátiles en 138. Falta repetirlo en producción.

Se redactaron tres documentos sin guardarlos (afectación, un alcalde y la cotización), no el paquete completo.
La prueba mostró tres fallos que ahora evita el código o la instrucción:

- Hugo pedía confirmar por qué salió Balboa. Se le dice que el alcance es una decisión tomada.
- Una tabla salía de un listado viejo, con 139 sedes y 700 portátiles. El código recorta también los otros libros.
- La ficha maestra decía 12 municipios. Los pone el código con la ficha del proyecto. Esto se comprobó con una
  prueba automática, no con otra redacción.
