# Precios unitarios de referencia de las gobernaciones

El presupuestador y los agentes con búsqueda consultan los análisis de precios unitarios (APU) que
publican las secretarías de infraestructura de las gobernaciones con la herramienta
`consultar_precios_unitarios`, sin gastar búsquedas en internet. Empezamos por Risaralda. Siguen los
departamentos vecinos (Caldas, Quindío, Valle del Cauca, Antioquia, Chocó, Tolima) y después los
principales.

## Qué trae

Risaralda, de la [página de precios unitarios](https://www.risaralda.gov.co/documentos/1221/precios-unitarios/)
de la Secretaría de Infraestructura:

- **Precios Unitarios 2026-IPC-Infraestructura V5-30-06-26.pdf**: capítulo 3, instalaciones eléctricas
  (media tensión, acometidas, tableros, iluminación, tomas, voz y datos, puesta a tierra, alumbrado
  público, apantallamiento, UPS), con precios de 2026 ajustados por IPC. 201 ítems.
- **APU Todos los Items 2025.pdf**: ítems generales (concretos, morteros, acero, transporte), capítulo 1
  de edificaciones de infraestructura social y comunitaria y capítulo 2 de vías, con precios de 2025.
  736 ítems. Su capítulo 3 se descarta porque el de 2026 lo reemplaza.

Cada ítem trae código, descripción, unidad, valor y su análisis: materiales, mano de obra, equipo e
ítems básicos, cada uno con cantidad, valor unitario, desperdicio o rendimiento y parcial.

Lo que dice la gobernación sobre esos valores:

- Son **costo directo**: no incluyen AIU ni transporte de materiales, que va como ítem aparte. PAGA,
  PMA y PGIO tampoco están incluidos.
- Se calcularon en Pereira, área urbana. Para las áreas rurales de Pereira, Dosquebradas y La Virginia
  y para los demás municipios hay que adaptarlos. La herramienta lo advierte cuando el municipio no es
  Pereira.
- La mano de obra incluye prestaciones, salud e ICBF.
- Son una guía para el evaluador, no precios obligatorios.

Los PDF originales se suben también a la carpeta **Precios de referencia** de la biblioteca, para que el
equipo los abra y Hugo los encuentre al buscar. Al publicar una versión nueva, súbela ahí también.

## Cómo se usa

`src/lib/ai/herramientas/precios-unitarios.ts` ubica el departamento por el municipio, busca los ítems por código o
por palabras y devuelve hasta seis, cada uno con un identificador de evidencia y su análisis completo.
Con tres o más palabras tolera que falte una de cada tres, porque el listado escribe distinto lo que
pide el presupuesto (20,7 MPa y no 21 MPa). Si el departamento no tiene listado, la herramienta lo
dice y nombra los que hay, para usarlos como referencia regional. El presupuestador entrega el valor
como sin IVA y pasa el mismo cotejo de evidencia que los precios leídos en internet.

## Actualizar o agregar una gobernación

Los portales piden un captcha para descargar, así que los PDF se bajan a mano.

1. Baja los PDF de la página de la gobernación. Quedan en `~/Downloads`.
2. Si cambió la versión, actualiza su entrada en `LISTADOS` de `scripts/precios-unitarios.ts`: nombre
   del archivo, vigencia, fecha, separador decimal y capítulos que se toman de cada archivo.
3. Corre `pnpm precios-unitarios:actualizar risaralda` (o con la carpeta de los PDF como segundo
   argumento).
4. Para una gobernación nueva, agrega su entrada en `LISTADOS` del script y su JSON en `LISTADOS` de
   `src/lib/ai/herramientas/precios-unitarios.ts`.

El script lee la posición de cada texto en el PDF y no usa IA. Antes de escribir el JSON comprueba que
cada ítem tenga descripción y unidad y que la suma de los parciales dé el valor del ítem, con un peso de
tolerancia por componente. Si algo no cuadra, falla con la lista de ítems. Los PDF tienen errores
propios que el script ya tolera: códigos con separadores mezclados (03,05.06), un código convertido
en fecha de Excel (43525) y códigos repetidos en ítems distintos, que se conservan los dos.
