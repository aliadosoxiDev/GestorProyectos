# Escritorio del proyecto: Hugo al centro y el proyecto en carpetas

Propuesta del 22 de diciembre de 2026. Cambia la distribución del detalle del proyecto: la
conversación con Hugo ocupa la mitad izquierda y a la derecha queda un **escritorio** con el
proyecto organizado en carpetas. Continúa [Hugo conversacional](2026-12-hugo-conversacional.md),
que ya juntó las herramientas y los hilos, y reemplaza su sección "Artefactos al lado".

Hay un [prototipo navegable](https://claude.ai/artifact/7MtcHirDxkycZHvNcw57Xd) con datos
inventados y respuestas fijas, privado mientras no se comparta. Daniel aprobó la dirección el 22
de diciembre. La fase E1 está hecha y de la E2 falta que el escritorio se abra solo (ver
[Detalle: Hugo y el escritorio](../producto/proyectos.md#detalle-hugo-y-el-escritorio)). Falta
probarlas con el equipo.

## Por qué

- El equipo trabaja sobre todo en el chat, que antes de E1 era una columna de 24 a
  29rem.
- Las páginas de etapa apilan todo en un solo scroll. Estructuración reúne expediente, presupuesto,
  evaluación, revisión y modelo MGA.
- El mismo contenido se repite según la etapa: el expediente está en las tres y el modelo MGA en
  dos. Para encontrar algo hay que recordar en qué etapa se ve.
- La vista previa de los documentos de Hugo solo se abre al lado en pantalla completa.

## Decisiones

1. **Carpetas por tema, no por etapa.** La etapa queda como una línea de avance en la cabecera.
2. **Las carpetas son vistas** calculadas de los datos que ya existen. No se guardan en la base ni
   se mueven archivos entre ellas. Un certificado puede verse en dos carpetas sin duplicarse.
3. **Dos niveles, tres como máximo**, contando la carpeta de la raíz.
4. **Cada carpeta tiene su ruta**, así que funcionan el botón de atrás, los enlaces y recargar.
5. **Revisar y editar a mano sigue en el escritorio**, con los paneles actuales. Hugo no reemplaza
   las tablas ni los botones de aprobar.
6. **Los controles no cambian.** Una carpeta de una etapa futura se puede abrir y dice qué falta
   para empezar, pero sus acciones siguen sujetas al estado del proyecto.

## Carpetas

| Carpeta | Contenido | Panel que se reutiliza |
|---|---|---|
| Idea | Ficha y evidencia, elegibilidad, formatos | `PanelIdea`, `TarjetaElegibilidad`, `PanelFormatos` |
| Expediente | Soportes y carpeta de Drive | `ExpedienteProyecto` |
| MGA | Modelo, evaluación económica, afectaciones OxI-R | `PanelModeloMga`, `PanelEvaluacionEconomica`, `AfectacionesOxiR` |
| Presupuesto y cronograma | Presupuesto, cronograma | `PanelPresupuesto` |
| Certificados | Paquete de la entidad territorial | `PanelCertificados` |
| Evaluación | Requisitos, revisión del equipo | `PanelEvaluacion`, `PanelRevision` |
| Documento técnico | Documento y PDF | `PanelFormulacion` |
| Radicación | Controles, plazo de revisión, observaciones | `PanelRadicacion`, `ObservacionesRadicacion`, `PlazoRevision` |

Radicación no estaba en el prototipo. Se agrega porque sus paneles hoy viven en Formulación y no
caben en ninguna de las otras siete.

El expediente empieza como una sola lista. `documentos` no guarda el tipo de soporte, así que
separarlo en técnicos, financieros y jurídicos exige clasificarlo antes (fase E4). Lo mismo aplica
a agrupar los certificados por entidad que firma, que depende de los datos del paquete.

## Fase E1: distribución y carpetas (hecha)

Sin cambios en la base de datos ni en los agentes. Lo que se decidió al hacerla:

- **Las rutas** cuelgan de `/proyectos/[id]`, sin un `/escritorio` intermedio. Las anteriores
  redirigen desde `next.config.ts`.
- **Las carpetas y sus rutas** están en `features/proyectos/domain/escritorio.ts`. El estado de cada
  una se calcula en una feature nueva, `features/escritorio/`, porque necesita las reglas de casi
  todas y `proyectos` no puede depender de ellas.
- **Los hilos de la idea** de un proyecto que ya avanzó se consultaban desde la cabecera de Hugo. Desde
  la fase U1 de [Un solo chat con Hugo](2026-12-un-solo-chat-con-hugo.md) son los mismos del proyecto.
- **La ficha del proyecto** sigue arriba del escritorio, y se pliega al entrar a una carpeta.

**Condición de cierre:** todo lo que hoy se puede hacer en las cuatro páginas se puede hacer desde
el escritorio, cambiar de carpeta no interrumpe una respuesta en curso ni borra lo escrito, y las
rutas anteriores llegan a su destino.

## Fase E2: Hugo usa el escritorio (hecha salvo el punto 2)

El punto 2 espera a ver cómo se usan los accesos: es el que más puede molestar y puede no hacer
falta. Además de la carpeta se manda el documento abierto, porque la tapa.

1. Una respuesta que cambia o lanza algo trae un acceso a su carpeta. Sale de `accion` y `edicion`
   del mensaje, que ya se guardan, sin pedirle al modelo que escriba rutas.
2. Al terminar un cambio en el turno activo, el escritorio abre el artefacto y resalta lo que
   cambió. No lo hace con mensajes del historial ni mientras la persona edita un campo.
3. Los documentos que genera Hugo se abren en el escritorio. En pantalla completa siguen al lado
   del hilo (`src/components/hugo/vista-previa-hugo.tsx`).
4. Hugo recibe qué carpeta está abierta, para entender "corrige esto". El identificador se valida
   contra la lista de carpetas en el servidor.

## Fase E3: una sola conversación

Estructuración y Formulación ya comparten hilos. Queda aparte el ideador, con sus mensajes en
`mensajes_hilo`, atados a una versión de la idea. Esta fase decide si esos hilos aparecen en la
misma lista o si se unifican las tablas. El plan detallado, por fases y con una prueba con el equipo
después de la primera, está en [Un solo chat con Hugo](2026-12-un-solo-chat-con-hugo.md).

## Fase E4: subcarpetas del expediente

Clasificar los soportes por tipo, con corrección manual, y agruparlos en el escritorio. Requiere
una columna o tabla nueva y su migración. Conviene cuando un expediente real sea difícil de
recorrer como lista.

## Qué probar con el equipo

- Pedir "encuentra el certificado de propiedad de las sedes" sin ayudar, y ver si van a la carpeta
  o le preguntan a Hugo.
- Si entienden MGA y Evaluación como carpetas distintas. Es la división con más dudas.
- Si les molesta que el escritorio cambie solo. Si molesta, E2 deja solo el acceso y no abre nada.
- Qué le piden a Hugo que el prototipo no sabe contestar.

## Riesgos

- **Perder el orden de trabajo.** Las páginas de etapa muestran pasos numerados. El estado de cada
  carpeta y "¿Qué nos falta?" deben cubrirlo. Si alguien nuevo no sabe por dónde seguir, la raíz
  del escritorio necesita destacar el siguiente paso.
- **Tablas anchas en media pantalla.** El presupuesto y el modelo MGA se diseñaron para una columna
  de hasta 64rem. Hay que revisarlos en un portátil de 1280 px, con el escritorio ampliado.
- **Más carga en el marco.** El marco ya hace once consultas y la entrada del escritorio suma las de
  cada carpeta. Van aparte, sin retrasar el chat. Si la entrada se siente lenta, conviene cargar el
  estado de cada carpeta por separado.
