# Separar el expediente de la feature `proyectos`

**Estado:** hecho el 2026-12-23 en seis commits. Falta la prueba manual con sesión iniciada.

Diferencias con lo planeado: `indexar-texto.ts` se movió con `data/` porque dos de sus tests lo usan,
`lector-expediente` y `modal-expediente-borrador` pasaron a la carpeta del asistente, y también se quitó
la dependencia de `chat` con `radicacion`, que ya no se usaba.

## Por qué

`src/features/proyectos/` tiene 213 archivos y unas 21.000 líneas, y otras nueve features dependen de
ella. Reúne dos responsabilidades:

- **El proyecto:** ficha, clasificación, estado, tablero, escritorio y asistente de creación.
- **El expediente:** documentos y versiones, texto extraído, índice de búsqueda, herramientas con que
  Hugo lo lee y carpeta de Google Drive.

La mayoría de los agentes necesita el expediente y poco del proyecto. `certificados`, por ejemplo,
solo usa módulos del expediente.

## Resultado

Una feature `expediente` con unos 108 archivos (32 de ellos tests) y 9.300 líneas. En `proyectos`
quedan unos 105 archivos.

```
proyectos  →  expediente  →  conversaciones, referencia
```

`expediente` no depende de `proyectos`. Las features que usan ambas declaran las dos, y `certificados`
deja de depender de `proyectos`. No cambian el comportamiento, las tablas, las rutas ni los
identificadores de las funciones de Inngest.

## Qué se mueve

| Capa | Pasa a `expediente` | Se queda en `proyectos` |
|---|---|---|
| `domain/` | archivos admitidos e ignorados, tablas, cálculo y cruce, citas, Drive y su estado, inventario, organización | estados, etapas, escritorio, identidad, colores, métricas, plazos, días hábiles, actividad de Hugo, borradores |
| `data/` | documentos, versiones, textos, fragmentos, fichas y carpeta de Drive | crear, actualizar, listar, obtener y eliminar proyectos, estado, clasificación, tipología, color y nombre corto |
| `server/` | textos, lectura, búsqueda, índice, clasificación de soportes, vista, Google Drive y las herramientas de expediente, Drive, código y simulador | entrevista, lectura del borrador y sus archivos y herramientas, limpieza de borradores, nombre corto, proyecto de la página |
| `components/` | `expediente/` salvo las dos piezas del asistente, y el ícono de Drive | asistente, `lector-expediente`, `modal-expediente-borrador`, tablero, ficha y escritorio |
| Raíz y `hooks/` | canal y selector de Google Drive | entrevista, lectura del expediente en el asistente, pantalla, ancho de Hugo |

El borrador del asistente se queda en `proyectos` aunque lea archivos: llena el formulario antes de
que exista un expediente.

## Dependencias que hay que cortar antes

Un análisis de los imports muestra que, con ese reparto, `expediente` solo volvería a `proyectos` por
`actions.ts`, `schemas.ts`, `types.ts` y el componente `SeccionEtapa`. En las acciones hay además
dos consultas del proyecto.

1. **`SeccionEtapa`** solo usa `CabeceraFija` y no sabe de proyectos. Pasa a `src/components/layout/`.
2. **`types.ts`**: `DocumentoVisor`, `VersionVisor`, `TextoVisorDocumento`, `DriveExpediente` y
   `CoincidenciaTexto` pasan a `expediente`. `DocumentoVisor` toma hoy la ficha y la cobertura de
   `ProyectoDetalle`: se derivan del resultado de `expedienteVigente` y del esquema.
3. **`documentosExpediente` y `driveExpediente`** reciben un `ProyectoDetalle` entero. Pasan a declarar
   solo los campos que leen.
4. **`proyectoExiste`** la necesitan las acciones de las dos features. Pasa a `src/db/`, donde ya están
   las consultas compartidas.
5. **`estadoExpedienteDrive`** llama a `obtenerProyecto`. Se queda en las acciones de `proyectos`,
   porque solo la usa el asistente.
6. **`schemas.ts`**: los de archivo, subida, registro y carpeta de Drive pasan a `expediente`. Los del
   borrador se quedan y extienden los de archivo.

## Orden de trabajo

Cada paso es un commit que deja `pnpm quality` en verde.

1. Hacer los cortes 1 a 4 sin mover la feature.
2. Crear `expediente` con `domain/`, los tipos y los schemas, y declararla en `DEPENDENCIAS`.
3. Mover `data/`.
4. Mover `server/`.
5. Mover los componentes, el hook y las acciones del expediente. Van juntos porque se importan entre sí.
6. Quitar de `DEPENDENCIAS` las declaraciones que ya no se usan, y actualizar `README.md` y las rutas
   citadas en `docs/`.

En los pasos 2 a 5 los archivos se mueven con `git mv` y solo cambian sus imports, para conservar el
historial. Las rutas citadas en documentos vigentes se corrigen en el mismo commit, porque
`pnpm docs:check` falla si no existen.

## Riesgos

- **Pestañas abiertas en el paso 5.** Mover una Server Action cambia su identificador, y una pestaña
  abierta antes del deploy falla al llamarla (ver
  [el incidente de la subida](../incidentes/2026-12-subida-con-pestana-de-deploy-anterior.md)). Fijar la
  clave de cifrado no lo evita. Conviene desplegarlo cuando nadie esté subiendo archivos.
- **Mocks de los tests.** Las rutas de `vi.mock` son texto y TypeScript no avisa si quedan viejas. Se
  buscan a mano en cada paso.
- **Consultas a la base.** Los pasos 1 y 3 tocan `data/`, así que también se corre `pnpm test:db`.
- **Scripts.** `scripts/` importa módulos del expediente por ruta relativa. Entran en el mismo cambio.

## Cómo se sabe que terminó

- `expediente` está en `DEPENDENCIAS` sin `proyectos` entre sus dependencias, y no hay ciclos.
- `certificados` ya no declara `proyectos`.
- Pasan `pnpm quality`, `pnpm test:db` y `pnpm build`.
- Prueba manual: subir, reemplazar y quitar un documento, vincular una carpeta de Drive, buscar en el
  expediente y crear un proyecto con el asistente.

## Después

Con el expediente aparte se puede exigir **una feature dueña por tabla**: lecturas libres y escrituras
solo desde la dueña, con un test y excepciones declaradas. Hoy `documentos` y `versiones_documento` se
escriben también desde `certificados` y `formatos`. No es parte de este plan.
