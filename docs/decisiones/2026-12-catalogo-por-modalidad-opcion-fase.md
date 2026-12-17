# Catálogo de requisitos por modalidad, opción y fase

**Fecha:** diciembre de 2026.

## Decisión

El proyecto guarda la opción de vinculación (`opcion`: Fiducia o Convenio) y la fase (`fase`:
prefactibilidad o factibilidad), y se eligen en el asistente al crearlo. Con la modalidad eligen
el catálogo de requisitos con que se evalúa: cada requisito de la tabla `requisitos` pertenece a
una modalidad, una opción y una fase.

Cada archivo de `contenido/requisitos/` es una lista de verificación y declara su modalidad, su fase y
las opciones a las que aplica. `pnpm db:seed` lo carga una vez por opción. Desde dic. 2026 es solo
la carga inicial: el catálogo se edita en la app (`/requisitos`) y el seed únicamente inserta los
códigos que faltan. Ver [Gestión de los datos de referencia desde la app](../planes/2026-12-gestion-de-datos-desde-la-app.md).

| Archivo | Fuente | Códigos |
|---|---|---|
| `oxi_tradicional-fiducia-factibilidad.json` | Anexo 10 | `ORD-` |
| `oxi_tradicional-convenio-factibilidad.json` | Anexo 21 | `CNV-` |
| `oxi_tradicional-fiducia-prefactibilidad.json` | Anexo 7 | `PRF-` |
| `oxi_tradicional-convenio-prefactibilidad.json` | Anexo 20 | `PRC-` |
| `oxi_reconstruccion-factibilidad.json` (Fiducia y Convenio) | Anexo 6 del Manual OXI-R | `OXIR-` |
| `oxi_reconstruccion-prefactibilidad.json` (Fiducia y Convenio) | Anexo 5 del Manual OXI-R | `OXIRP-` |

Los códigos siguen la numeración de cada anexo. Lo que exige el Manual Operativo o el Decreto 1389
y la lista no nombra lleva letra (`OXIR-04A`, financiación 100 % con Obras por Impuestos) o va
después del último numeral (`OXIR-14`, requisitos sectoriales). Los certificados que la lista
agrupa en un numeral se separan con la letra del anexo (`OXIR-12A` a `OXIR-12E`). El prefijo distingue la lista, porque el mismo
número cambia de sentido entre listas (el 15 es requisitos sectoriales en el Anexo 10 y alineación
con el PATR en el 21).

Cada requisito declara además el entregable del expediente en que se verifica (`documento`: carta,
documentos del contribuyente, MGA con documento técnico y cronograma, matriz de riesgos, estudios,
presupuesto, predio, certificados de la entidad territorial o soportes sectoriales). La pantalla
`/requisitos` agrupa por él, con el formato de la carpeta de la ART que corresponde a cada uno
(`src/features/requisitos/domain/documentos.ts`). Los criterios de elegibilidad, como la localización o la
financiación 100 % con Obras por Impuestos, van en la MGA porque ahí los revisa la ART.

En la modalidad ordinaria, la opción también limita las líneas de inversión: con Fiducia solo se
ofrecen las que cubren los seis sectores de los Anexos 7 y 10 (`lineasAdmitidas` en
`src/features/catalogos/lineas-inversion.ts`).

## Por qué

- La ART revisa con una lista distinta para cada opción y fase. Cambian la carta (Anexos 6, 11, 19
  y 22), los territorios elegibles (Convenio admite PDET y departamentos amazónicos), los sectores
  (6 en Fiducia, 13 en Convenio) y lo que se presenta (en prefactibilidad, el presupuesto de
  estudios y diseños, no el del proyecto).
- Un catálogo único con el texto de las dos opciones obligaba al evaluador a deducir la opción de
  la carta o de la MGA, y no servía para prefactibilidad.
- Un archivo por lista deja ver en un diff qué cambió cuando la ART publica una versión nueva.

## Consecuencias

- Los proyectos y requisitos anteriores quedaron en Fiducia y factibilidad (los valores por
  defecto de las columnas), que es lo que el catálogo único asumía.
- El evaluador recibe la opción y la fase en los datos del proyecto, y de la biblioteca solo la
  lista de verificación que les corresponde (`opciones` y `fases` en `contenido/referencia/fuentes.json`).
- La opción y la fase solo se cambian mientras el proyecto está en borrador, como el resto de sus
  datos. Pasar un proyecto aprobado en prefactibilidad a factibilidad todavía no tiene flujo.
- Los catálogos de reconstrucción se armaron primero desde el Manual OXI-R y se renumeraron al
  llegar los Anexos 5 y 6 (dic. 2026). Varios códigos cambiaron de sentido (`OXIR-05` era la
  financiación y ahora es la matriz del rubro contingente). Como los resultados apuntan al
  requisito por id, una evaluación anterior a ese cambio muestra el nombre nuevo: hay que
  reevaluar esos proyectos. Desde que el catálogo se edita en la app, cada resultado guarda una
  copia del código, el nombre y la obligatoriedad, y una edición posterior ya no lo cambia. Ver [Biblioteca de referencia](../planes/2026-12-biblioteca-referencia-aliados-oxi.md).
