# Modelo MGA: el proyecto como datos

El modelo MGA guarda el proyecto de inversión con la estructura de la MGA y no como prosa:
identificación, sitios de intervención y cadena de valor, con un id estable por elemento y el
respaldo de cada cifra. Es la base sobre la que las fases siguientes del
[plan del modelo central MGA](../planes/2026-12-modelo-central-mga.md) montan las comprobaciones de
coherencia, el trabajo de Hugo y los documentos generados. Por ahora es de solo lectura.

## Qué guarda

Una fila por proyecto en `modelos_mga` (`db/schema/modelos-mga.ts`), con el modelo en `jsonb`, una
`version` que sube con cada guardado y las fuentes con que se armó.

| Parte | Contenido |
|---|---|
| Identificación | Alineación con instrumentos de planeación, problema central y su magnitud, causas y efectos en dos niveles, participantes, población afectada y objetivo, objetivo general y objetivos específicos con las causas que atienden |
| Sitios | Sedes o sitios de intervención con municipio, código oficial, coordenadas y beneficiarios |
| Cadena de valor | Productos con el objetivo que atienden, el componente del presupuesto que los costea, sus sitios, indicadores y actividades |

Cada cifra (magnitud del problema, población, beneficiarios, metas) lleva su respaldo: **con
fuente** (cita verificada a un documento del expediente), **confirmado** (lo fijó una persona) o
**sin respaldo**. El panel lo muestra con un punto de color junto al dato.

Lo que se calcula no se guarda: valor total, árboles, regionalización y costos por beneficiario.

## Cómo se arma

`armarModelo` (`features/mga/domain/armado.ts`) lo arma con lo que ya existe del proyecto:

| Del modelo | Sale de |
|---|---|
| Problema, causas y efectos | Árbol de problemas del documento técnico (la última formulación aprobada o, si no hay, la última con documento). Sin documento, de la idea aprobada, todas como directas |
| Objetivo general y específicos | Árbol de objetivos o, sin él, la idea aprobada |
| Población objetivo y alineación | La idea aprobada. La cantidad queda sin respaldo, con la fuente que escribió Hugo como nota |
| Sitios | Uno por municipio del proyecto, sin beneficiarios |
| Productos | Un producto por componente del presupuesto, con las actividades del cronograma de ese componente. Sin presupuesto, los productos de la idea |

Las relaciones solo se atan cuando no hay duda: un objetivo atiende la causa directa de su misma
posición si hay tantos objetivos como causas directas, un producto atiende el objetivo de su
posición si hay tantos productos como objetivos y va al único sitio si el proyecto tiene uno. Lo
demás queda sin vincular y se ve así en el panel.

Se arma solo al aprobar la idea, y desde el panel con **Armar el modelo** o **Volver a armar**.
Volver a armar conserva los ids de lo que sigue (por texto, municipio, componente o actividad del
cronograma) y no pisa una cifra con fuente o confirmada. El panel avisa cuando la idea, el
documento técnico o el presupuesto cambiaron después del último armado.

## Integridad

Antes de cada guardado, `guardarModeloMga` valida el modelo con `modeloMgaSchema` y con
`revisarReferencias` (`features/mga/domain/referencias.ts`): ningún id repetido, ninguna relación
hacia un elemento que no existe y ninguna causa o efecto que cuelgue de otro indirecto. Si algo
falla no se guarda. Como en el presupuesto, quien guarda dice qué versión leyó y un guardado en el
medio no se pisa.

Esa revisión no juzga la coherencia (una causa sin objetivo, un objetivo sin producto): eso llega
con las comprobaciones de la fase 2.

## Fotos

`versiones_modelo_mga` guarda una copia inmutable del modelo al declarar el proyecto listo para
radicar (ver [Formulación](formulacion.md#declarar-listo-para-radicar)) y al moverlo a Radicado, con
la versión, las fuentes y quién lo hizo. Si el proyecto no tenía modelo, se arma antes de la foto.
Un fallo al tomarla queda en el registro y no deshace el cambio de estado.

## Dónde se ve

En las páginas de Estructuración y de Formulación, en la sección **Modelo MGA**
(`features/mga/components/panel-modelo-mga.tsx`). Volver a armar solo está disponible mientras el
proyecto está en esas etapas.
