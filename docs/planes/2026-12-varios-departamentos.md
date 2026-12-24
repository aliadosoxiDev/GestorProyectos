# Proyectos en varios departamentos

No es lo más frecuente, pero hay bastantes casos. El que lo destapó es la dotación tecnológica del
Eje Cafetero (BPIN 20230214000118): La María e Instituto Mistrató en Mistrató (Risaralda), Monseñor
Alfonso de los Ríos en Palestina (Caldas) y Liceo Quindío en Salento (Quindío). La ficha solo admitía
un departamento, así que la ubicación quedaba vacía.

Regla que dio el equipo el 24 de diciembre de 2026: **en cada departamento hay una entidad
beneficiaria**. Puede ser una institución educativa, la ciudad o el departamento.

Al 24 de diciembre de 2026 la fase 1 está en el código y el resto queda en pausa.

## Fase 1: la ficha (hecha, sin probar con una lectura real)

El comportamiento vigente está en [Proyectos, Cobertura](../producto/proyectos.md). En resumen:

- El departamento principal sigue en `departamento`, `municipios` y `entidad`. Los demás van en
  `otrosTerritorios` (columna `otros_territorios`, migración `0087`).
- Los admiten el formulario, la lectura del expediente, la conversación, el tablero, la búsqueda, la
  elegibilidad y los municipios del modelo MGA.
- No se convirtió `departamento` en una lista: así no hay datos que copiar y los proyectos de un
  solo departamento conservan sus huellas, sin repetir evaluaciones.

## Fase 2: certificados y formatos

Hoy arman un solo juego, con la entidad y el departamento principales. Falta uno por territorio.

- `quienFirma` y `esDepartamental` (`src/features/certificados/domain/catalogo.ts`) deciden por el
  nombre de la entidad: si no dice gobernación o departamento, la tratan como municipal. Con un
  colegio como beneficiaria hay que decidir quién firma por él. La misma regla está en
  `src/features/formatos/domain/catalogo.ts`.
- El ámbito de cada certificado es solo el nombre del municipio. Con varios departamentos necesita
  también el departamento, porque hay nombres repetidos.
- **Pregunta abierta:** cuando la beneficiaria es una institución educativa, ¿quién firma, el
  colegio, la alcaldía o la gobernación? Por los nombres de los archivos, el expediente del Eje
  Cafetero trae certificados de gobernaciones, alcaldías y secretarías de cada territorio. Conviene
  leerlos antes de preguntar.

## Fase 3: presupuesto y MGA

- `cotizarAcuerdoMarco` (`src/features/presupuesto/server/cotizar-acuerdo-marco.ts`) busca todos los
  municipios en un solo departamento. Cada entrega debe llevar el suyo.
- El certificado de precios (`src/features/presupuesto/server/certificado.ts`) nombra un solo
  territorio, y los precios unitarios de referencia son por gobernación.
- La matriz de riesgos (`src/features/presupuesto/server/excel-riesgos.ts`) y la hoja Localización de la plantilla
  MGA escriben un solo lugar.
- El modelo MGA ya recibe los municipios de todos los departamentos, pero sus sitios guardan solo el
  nombre: con dos municipios que se llamen igual no se distinguen.

Al terminar cada sección se quita su aviso
(`src/features/proyectos/components/aviso-varios-departamentos.tsx`).

## Lectura del expediente: lo que cambió y lo que falta

Con los 216 documentos del mismo proyecto aparecieron otros fallos, ya corregidos:

- La ficha que exporta la MGA (`BPINMGA2023….pdf`) no se reconocía y quedaba fuera de los 30
  documentos que lee Hugo, mientras las versiones viejas ocupaban los cupos.
- La Agencia de Renovación del Territorio quedaba como beneficiaria porque una ficha la trae como
  "Entidad". Las entidades nacionales se descartan en código.
- Una capa de mapa incompleta salía como error de subida. Ahora es un aviso aparte.

Queda por mejorar:

- Los presupuestos ocupan 10 de los 30 cupos: sus nombres varían demasiado para reconocerlos como
  versiones del mismo documento.
- A una fecha sin año ("18 DIC") se le supone el último año que aparece en los nombres, y puede pasar
  por reciente un documento viejo.

En Ideación Hugo llena como máximo ocho campos del formulario. Modalidad, opción, fase, línea, tipo y
tipología se omiten a propósito en esa etapa. "Hugo llenó 5 campos" no significa que falten ocho.

## Cómo retomar

1. Confirmar que la migración `0087` corrió en producción (`pnpm db:migrate:prod`). Sin ella fallan
   las páginas de proyectos del código publicado.
2. Crear en local un proyecto nuevo con la carpeta del Eje Cafetero y revisar que cada municipio y
   cada institución queden en su departamento. Repetirlo con DeepSeek, que es el modelo de producción.
3. Resolver la pregunta de quién firma y seguir con la fase 2.
