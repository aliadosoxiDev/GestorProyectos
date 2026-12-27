# El egress de Supabase subió a 1,9 GB en un día: lecturas repetidas del texto del expediente y de los originales

**Fecha:** 2026-12-17
**Entorno:** producción (Supabase Free Plan, Vercel, Inngest Cloud)
**Impacto:** el 17 de diciembre el egress del día llegó a 1,9 GB: 1,36 GB del pooler de Postgres
(Shared Pooler Egress) y 558 MB de Storage. En 8 días del periodo (9 de diciembre a 9 de enero) ya
se habían usado 2,92 GB de los 5 GB del plan gratuito. A ese ritmo el límite se pasaba antes de que
terminara el periodo. No hubo cortes ni errores visibles.

## Síntoma

En el panel de uso de Supabase (Organization, Usage, Egress) la barra del 17 de diciembre era
varias veces más alta que la de los días anteriores, y la mayor parte era del pooler.

## Diagnóstico

Ni Supabase ni `pg_stat_statements` dan bytes por consulta, pero `pg_stat_statements` sí da filas y
llamadas desde su último reinicio (9 de diciembre). Multiplicando las filas por el tamaño medio de
las columnas que devuelve cada consulta sale una estimación. Todo se hizo con lecturas sobre la base
de producción (`DATABASE_URL` de `.env.produccion`):

```sql
-- Consultas que más filas devuelven y cuántas veces corrieron
select calls, rows, left(regexp_replace(query, '\s+', ' ', 'g'), 200)
from pg_stat_statements order by rows desc limit 25;

-- Tamaño de las columnas pesadas
select avg(octet_length(texto)), max(octet_length(texto)), sum(octet_length(texto))
from textos_documento;

-- Peso de los originales en Storage
select pg_size_pretty(sum((metadata->>'size')::bigint)) from storage.objects;
```

Datos de partida: `textos_documento.texto` sumaba 112 MB, con 233 KB de promedio y libros de hoja
de cálculo de hasta 10,5 MB de texto. Los originales de la biblioteca sumaban 103 MB, con uno de 31 MB.

| Origen | Qué pasaba | Estimado |
|---|---|---|
| Lectura por lotes de la ideación y la evaluación | Cada lote traía el texto entero de sus documentos aunque solo usara un tramo. Un libro de 10 MB partido en lotes se descargaba completo en cada lote | ~300 MB o más |
| Agentes que arman el prompt con el expediente | Tres lecturas de unos 215 textos, de unos 100 MB cada una | ~300 MB |
| Indexación de fragmentos (`expediente:indexar:prod`) | Leyó una vez todo el texto para llenar `fragmentos_documento`. No se repite | ~100 MB |
| Listado del expediente con su versión actual | 1.552 llamadas y 344 mil filas de ~410 B, en cada carga y cada refresco de las etapas | ~140 MB |
| Fila completa de `ideaciones` | ~6.000 lecturas de 18 a 38 KB (`traza`, `investigacion`, `perfil`) | ~150 MB |
| Miniaturas de la biblioteca (Storage) | Cada miniatura descargaba el original completo. La caché del navegador duraba una hora | hasta 103 MB por visita |

El patrón detrás del listado y de las ideaciones: las páginas de ideación, formulación,
estructuración, expediente y biblioteca hacen `router.refresh()` cada 2,5 a 5 segundos mientras
Hugo trabaja. Cada refresco repite **todas** las consultas de la página, y el layout de las etapas y
su página pedían cada uno el proyecto con su expediente. El refresco seguía con la pestaña oculta.
`pg_stat_statements` lo muestra: 4.144 lecturas del proyecto y 4.171 de los hilos en ocho días.

## Causa

Tres hábitos que con expedientes chicos no se notaban y con uno de 222 documentos sí:

1. Leer el texto entero de una versión para usar un pedazo (lotes) o para dibujar una miniatura
   (el original entero).
2. Refrescar la página entera para enterarse de un cambio de estado, sin detenerse con la pestaña
   oculta.
3. Pedir el mismo dato dos veces en una misma petición (layout y página).

El pico del 17 juntó esos hábitos con trabajo puntual del día: la indexación del expediente, pruebas
de ideación con lectura por lotes y la sincronización de los anexos de la ART.

## Solución

- `2f6e4f1`: los lotes piden a Postgres solo el tramo de cada segmento (`tramosDeLote` en
  `src/features/proyectos/data/tramos-de-lote.ts`). Antes de usarlo se verifica contra el plan la
  huella del texto entero y su largo. Si no cuadra (sin huella, un emoji que descuadra las
  posiciones entre Postgres y JavaScript, o un expediente que cambió), se lee entero como antes. Los
  libros de hoja de cálculo se siguen leyendo enteros. El modelo recibe los mismos bloques.
- `08d1b86`: la miniatura dibujada desde el original se guarda en Storage
  (`miniaturas/v<versión>/<ruta del original>.html`, ver `rutaMiniatura` en `src/lib/storage.ts`) y
  se sirve esa las siguientes veces. El respaldo con texto no se guarda. La miniatura se borra con su
  original. Para formatos sin dibujo propio ya no se descarga el original.
- `2f2eada`: el refresco automático (`useRefrescoPeriodico` en
  `src/components/estado/auto-refresco.tsx`) se detiene con la pestaña oculta y refresca al volver.
  El layout y las páginas de las etapas comparten el proyecto con `React.cache`
  (`src/features/proyectos/server/obtener-proyecto-pagina.ts`). Las Server Actions e Inngest siguen
  usando `obtenerProyecto`, que siempre consulta.

Queda abierto: los agentes (ideación, evaluación, formulación, presupuesto) leen el texto del
expediente completo porque lo necesitan en el prompt. La ideación lo lee dos veces, una al planear y
otra al idear. No se tocó para no cambiar cómo se reparte el texto entre documentos. Conviene medir
de nuevo después del deploy antes de decidir.

**Actualización del 27 de diciembre:** la doble lectura de la ideación ya se había quitado en `04ff90e`.
Quedaban pasos que descargaban el texto de todo el expediente sin usarlo: cada lote de búsqueda de
precios del presupuesto, la matriz de riesgos en la modalidad ordinaria, y en la formulación la
fijación de los insumos y la compilación. Ahora leen solo la ficha o los metadatos. Los pasos que
redactan sí lo siguen leyendo, porque va en el prompt. Para sacar los archivos del egress de Supabase,
ver [Archivos en Cloudflare R2](../operaciones/archivos-en-r2.md).

Estos cambios (`8de1363`) se desplegaron el mismo 27 de diciembre, con el ciclo en 5,30 de 5 GB y sin
restricción visible en el panel. Falta medir el efecto: la referencia es un promedio estimado de
0,24 GB al día, y hay que compararla con días de uso parecido.

## Cómo detectarlo otra vez

- En Supabase, el egress por día: el pooler alto indica lecturas de la base y Storage alto indica
  descargas de originales.
- `pg_stat_statements` ordenado por `rows` y por `calls`. Una consulta con miles de llamadas
  suele venir de un refresco periódico. Una que devuelve `texto` sin `substr` trae textos enteros.
- `select stats_reset from pg_stat_statements_info` dice desde cuándo cuentan las cifras. Para
  medir el efecto de un cambio sirve reiniciarlas con `select pg_stat_statements_reset()` después
  del deploy y comparar días comparables.
- Antes de leer `textos_documento.texto` o de descargar un original, preguntar si basta un tramo,
  los metadatos (`caracteres`, `huella`) o una copia ya procesada.
