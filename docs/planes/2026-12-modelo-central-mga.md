# Modelo central MGA: el proyecto como datos y los documentos como vistas

Revisión del 18 de diciembre de 2026. Amplía y absorbe
[Marco lógico estructurado, coherencia y respaldo de cada dato](2026-12-marco-logico-y-coherencia.md):
de ese plan se conservan tal cual el **respaldo de un dato**, la **sincronización cuando una
persona edita** y la **captura de evidencia sin fricción**. Aquí no se repiten.

## Diagnóstico

La app está construida alrededor de los agentes y los documentos, no del proyecto de inversión.

1. **La MGA vive en la prosa.** `DocumentoTecnico` (`db/schema/formulaciones.ts`) son capítulos
   con párrafos y tablas de texto. La cadena de valor es una tabla de strings que el modelo
   escribe "con nombres del catálogo cuando los conozca". La coherencia entre problema,
   objetivos, productos, indicadores, actividades y presupuesto la revisa un LLM.
2. **Cuatro fuentes de verdad sin vínculos.** `PerfilIdea` (listas de texto sin id), el
   presupuesto (estructurado), el documento técnico (prosa) y la plantilla de requerimientos MGA
   en Excel (la llena otro agente, `features/formatos/domain/catalogo.ts`). Un cambio en una no
   llega a las otras.
3. **Los datos del proyecto viven dentro de las corridas.** `ideaciones`, `presupuestos` y
   `formulaciones` mezclan la ejecución del agente (estado, tokens, rondas) con el artefacto. La
   verdad del proyecto es "el JSON de la última corrida aprobada".
4. **Faltan módulos enteros de la MGA.** No hay estudio de necesidades (oferta, demanda,
   déficit), alternativas comparables, costos de operación, beneficios, flujo económico ni
   indicadores de decisión, ni programación por vigencia, fuentes de financiación,
   regionalización o focalización como datos.
5. **"Listo para radicar" no exige nada.** `registrarRevisionFormulacion`
   (`features/formulacion/data/registrar-revision-formulacion.ts`) deja el proyecto en `listo` al
   aprobar, y `dictamenVigente` (`features/formulacion/domain/estados.ts`) solo comprueba que el
   dictamen sea de la edición actual, no que sea favorable. Además el tablero permite
   `en_formulacion → listo` a mano (`features/proyectos/domain/estados.ts`).
6. **OXI-R es un enum y un texto.** La diferencia con el régimen ordinario es qué catálogo de
   requisitos se carga y `vinculoEmergencia: string | null`. No hay un registro de la afectación
   por sede o sitio que permita responder qué parte de cada peso corresponde a un daño acreditado.

Lo que sí funciona y se toma como modelo: el presupuesto (insumos con origen por cifra, el código
calcula, lo del equipo no se pisa), las comprobaciones por requisito con veredicto calculado
(`features/evaluaciones/domain/comprobaciones.ts`), las citas cotejadas (`cotejarSoportes`), los
fragmentos con página y las reglas de arquitectura que hace cumplir `test/arquitectura.test.ts`.

## Principio

**El proyecto es un modelo de datos. Los agentes proponen cambios a ese modelo, una persona los
acepta cuando hace falta, el código calcula y comprueba, y los documentos se generan desde él.**

| Tarea | Responsable |
|---|---|
| Proponer causas, alternativas, riesgos y supuestos | Hugo |
| Extraer cifras del expediente con su cita | Hugo, verificado por `cotejarSoportes` |
| Decidir si dos cifras coinciden, si una relación existe o si falta algo | Código |
| Presupuesto, flujo económico e indicadores de decisión | Código |
| Validar códigos de producto e indicador | Catálogo del DNP en la base |
| Reglas normativas explícitas (territorio elegible, topes, requisitos por fase) | Código |
| Interpretar una excepción normativa o aprobar la solución técnica | Persona responsable |
| Redactar la prosa (justificación, diagnóstico, análisis) | Hugo, sobre datos ya fijados |

Mientras dure este plan no se agregan agentes ni proveedores de modelos. Las funciones
conversacionales nuevas son solo las de [Hugo conversacional](2026-12-hugo-conversacional.md),
que trabaja sobre este modelo.

## Modelo de datos

### Decisión: un documento versionado por proyecto, no una tabla por concepto

Una fila por proyecto en `modelos_mga`, con el modelo en `jsonb` validado con Zod, `version`
para no pisar un guardado posterior (el patrón de `presupuestos`) y ids estables que pone el
código. Se descarta normalizar cada concepto (causas, productos, indicadores...) en tablas
propias porque:

- El modelo se edita y se aprueba como una unidad. Guardar, comparar versiones y tomar una foto
  al aprobar es copiar un `jsonb`. Con quince tablas, la foto y el control de concurrencia son
  mucho más caros.
- La integridad que importa es interna (un producto apunta a un objetivo del mismo proyecto). La
  garantiza una función pura `revisarReferencias(modelo)` con tests, que corre antes de cada
  guardado y rechaza el cambio si deja un id colgando.
- La consulta entre proyectos (por ejemplo, todos los productos con cierto código DNP) no es
  central hoy. Si llega a serlo, se resuelve con índices sobre rutas del `jsonb` o una vista.

Van en tablas relacionales solo los datos de referencia y lo que tiene ciclo de vida propio:

| Tabla | Qué guarda |
|---|---|
| `modelos_mga` | El modelo vigente del proyecto, `version`, `actualizadoPor` |
| `versiones_modelo_mga` | Fotos inmutables: al aprobar una formulación, al declarar listo y al radicar, con el motivo |
| `catalogo_productos_dnp`, `catalogo_indicadores_dnp` | Catálogo de productos e indicadores, con la versión de la publicación de la que salió |
| `parametros_evaluacion` | Tasa de descuento, razones precio cuenta y demás parámetros del DNP, con vigencia y fuente |
| `excepciones_radicacion` | Excepciones internas justificadas (ver Control de radicación) |
| `observaciones_radicacion` | Devoluciones de la ART o del ministerio, plazo y respuesta (fase 8) |

### Forma del modelo

Todo elemento lleva `id`. Toda cifra que importa es un `Dato<T>` con el respaldo del plan de
marco lógico (con fuente, confirmado o sin respaldo).

```ts
type Dato<T> = { valor: T | null; respaldo: Respaldo; actualizadoPor: string; actualizadoEn: string };

type ModeloMga = {
  identificacion: {
    alineacion: { id; instrumento: "pnd" | "departamental" | "municipal" | "sectorial" | "reconstruccion"; programa; meta: string | null; respaldo }[];
    problema: { enunciado: string; magnitud: Dato<{ cantidad: number; unidad: string; anio: number }> };
    causas: { id; texto; padreId: string | null }[];   // padreId null: causa directa
    efectos: { id; texto; padreId: string | null }[];
    participantes: { id; actor; entidad; posicion: "cooperante" | "beneficiario" | "oponente" | "perjudicado"; interes; contribucion }[];
    poblacion: { afectada: Dato<number>; objetivo: Dato<number>; caracteristicas: { id; categoria; valor: Dato<number> }[] };
    objetivoGeneral: string;
    objetivosEspecificos: { id; texto; causaIds: string[] }[];
  };
  /** Sedes o sitios de intervención: la unidad donde se cuentan beneficiarios, cantidades y, en OXI-R, la afectación. */
  sitios: { id; nombre; codigoOficial: string | null; municipio: string /* DIVIPOLA */; coordenadas: [number, number] | null;
            beneficiarios: Dato<number>; afectacion: AfectacionOxiR | null }[];
  preparacion: {
    necesidades: { id; bien; unidad; serie: { anio; oferta: Dato<number>; demanda: Dato<number> }[] }[];
    alternativas: { id; nombre; descripcion; seleccionada: boolean; costoInversion: Dato<number> | null; motivo: string }[];
    productos: { id; objetivoId; codigoDnp: string | null; nombre; unidad; sitioIds: string[];
                 indicadores: { id; codigoDnp: string | null; nombre; unidad; meta: Dato<number> }[];
                 actividades: { id; nombre; etapa: "preinversion" | "inversion" | "operacion"; componenteId: string | null }[] }[];
    riesgos: { id; nivel: "proposito" | "componente" | "actividad"; refId: string | null; tipo; descripcion;
               probabilidad: 1 | 2 | 3 | 4 | 5; impacto: 1 | 2 | 3 | 4 | 5; efectos; mitigacion }[];
    operacion: { responsable: string; costoAnual: Dato<number>; compromiso: Respaldo } | null;
    beneficios: { id; tipo: "beneficio" | "costo_evitado" | "ingreso"; descripcion; serie: { anio; cantidad: Dato<number>; valorUnitario: Dato<number> }[] }[];
  };
  evaluacion: { metodo: "costo_beneficio" | "costo_eficiencia"; horizonteAnios: number; parametros: string /* id de parametros_evaluacion */ };
  programacion: {
    metasPorVigencia: { indicadorId; vigencia: number; meta: number }[];
    fuentes: { id; tipo: "oxi" | "entidad_territorial" | "otra"; entidad: string; vigencia: number; valor: Dato<number> }[];
    focalizacion: { id; categoria: string; beneficiarios: Dato<number> }[];
  };
};
```

Lo que **no** se guarda porque se calcula: valor total y duración (del presupuesto y el
cronograma), árboles de problemas y objetivos (de causas, efectos y objetivos), regionalización
(de sitios y partidas), costo por beneficiario y por unidad de producto, flujo económico e
indicadores de decisión.

### Cambios en tablas existentes

- **Presupuesto.** `ComponentePresupuesto` queda atado a un producto (`productoId`), y
  `PartidaPresupuesto` gana `distribucion: { sitioId; cantidad }[]` opcional. Con eso la
  regionalización y la meta por sitio salen de las mismas cantidades. La regla del plan de
  presupuesto ("los componentes son los productos") pasa de ser una instrucción al modelo a
  ser una relación.
- **Proyecto.** `proyectos` no cambia en esta etapa. El contribuyente como entidad (NIT, soportes,
  alianzas) queda fuera: afecta la carta y los requisitos del contribuyente, no la coherencia de
  la MGA.
- **Ideación.** `PerfilIdea` sigue siendo el registro de la idea. Al aprobarla se arma el
  borrador del modelo. Desde la fase 3, el ideador propone directamente sobre el modelo.
- **Formulación.** `DocumentoTecnico` se conserva para las corridas viejas. Las nuevas guardan
  prosa con marcadores y la versión del modelo con que se armaron.

## Control de radicación

Una función pura `revisarRadicacion(proyecto, modelo, presupuesto, evaluacion, formulacion,
excepciones)` devuelve los bloqueos. La usan tres lugares: la acción que aprueba la formulación,
la transición a `listo` y el resumen del proyecto. **Aprobar el documento técnico ya no mueve el
proyecto a `listo`.** Declararlo listo es un paso aparte, de una persona responsable, que solo se
habilita sin bloqueos y que guarda una foto en `versiones_modelo_mga`.

| Control | Desde qué fase existe |
|---|---|
| Dictamen vigente y **favorable** de la formulación | 0 |
| Revisión de requisitos aprobada, sin `no_cumple` en obligatorios | 0 |
| Presupuesto sin alertas altas ni partidas sin precio | 0 |
| Referencias del modelo completas (causa sin objetivo, objetivo sin producto...) | 2 |
| Productos e indicadores con código válido del catálogo | 2 |
| Elegibilidad territorial y sectorial del régimen | 2 |
| Datos clave con respaldo | 3 |
| Documento generado de la versión vigente del modelo | 4 |
| En OXI-R, todo sitio con intervención tiene afectación acreditada | 5 |
| Evaluación económica calculada y con supuestos respaldados | 7 |
| Observaciones de la ART o del ministerio sin responder | 8 |

Una excepción interna se registra con requisito, motivo, quién y cuándo, y se muestra en el
resumen. Un requisito marcado como obligatorio por la norma **no** admite excepción: la tabla de
requisitos gana el campo `exceptuable` y por defecto es `false`.

## OXI y OXI-R

La selección de catálogo por modalidad, opción y fase se mantiene. Se agregan reglas en código y
un bloque propio de OXI-R.

- **Elegibilidad** (`features/elegibilidad/`, fase 2): funciones puras sobre los municipios del
  proyecto, la línea, la tipología y la opción. Usan los catálogos que ya existen
  (`features/catalogos/territorios-oxi.ts`, ZOMAC, DIVIPOLA). Cada regla cita el artículo o
  anexo del que sale. Responde temprano, desde Ideación, si el proyecto es viable en el régimen.
- **Afectación OXI-R por sitio** (fase 5): estado previo, evento, daño identificado, evidencia
  (documentos del expediente con cita), registro o certificación que la acredita, intervención
  propuesta y su relación con el daño. Con la `distribucion` de las partidas, el código calcula
  qué parte del presupuesto va a sitios con afectación acreditada y marca lo que no.
- **Versión normativa.** Los catálogos de requisitos y del DNP y los parámetros de evaluación
  llevan versión. La foto al declarar listo y al radicar guarda con cuáles se armó el proyecto,
  para que una actualización posterior no lo vuelva incoherente sin aviso.

## Documentos como vistas

Desde la fase 4, cada entregable se arma desde el modelo y no lo redacta un agente:

| Entregable | Qué pone el código | Qué escribe Hugo |
|---|---|---|
| Documento técnico | Árboles, cadena de valor, población, tablas de presupuesto, cronograma, riesgos, indicadores y cifras (marcadores) | Justificación, diagnóstico, descripción de alternativas, análisis |
| Plantilla de requerimientos MGA (Excel) | Todas sus hojas (en la fase 4, las que el modelo cubre) | Nada. Deja de llenarla un agente (en la fase 4 sigue con las hojas que el modelo no cubre) |
| Matriz de riesgos | Desde `riesgos` | Nada |
| Resumen para MGA Web y PIIP | Una vista con los campos en el orden de las pantallas, para copiar | Nada |

No se plantea cargar la MGA Web automáticamente.

## Requisitos a lo largo del ciclo

Hoy la revisión de requisitos castiga a un proyecto propio por no tener lo que precisamente se
está formulando. Cada requisito del catálogo gana dos campos:

- `exigibleDesde`: `ideacion`, `estructuracion`, `formulacion` o `radicacion`. Antes de esa etapa
  el requisito aparece como pendiente, no como incumplido.
- `verificaCon`: `expediente` (lo lee el evaluador como hoy), `modelo` (lo comprueba el código
  sobre el modelo, por ejemplo "cadena de valor con productos del catálogo") o `tercero` (un
  soporte que firma otro y que solo se puede pedir).

El `origen` del proyecto pesa: en uno `externo` la revisión arranca completa desde el expediente
recibido, y en uno `propio` sigue las etapas.

En la interfaz, la feature `evaluaciones` pasa a llamarse **revisión de requisitos**, para no
confundirla con el módulo de Evaluación de la MGA. El código conserva el nombre: renombrar
tablas y carpetas no aporta nada.

## Fases

Cada fase deja algo usable y se puede detener ahí.

| # | Fase | Entrega | Depende de |
|---:|---|---|---|
| 0 | Control de radicación y deuda normativa | Aprobar exige dictamen favorable. Se quita `en_formulacion → listo` del tablero. `revisarRadicacion` con los controles de fase 0. Contraste de los JSON de OXI-R con los Anexos 5 y 6 ya sincronizados, y README corregido | Nada |
| 1 | Núcleo del modelo | `modelos_mga`, `versiones_modelo_mga`, feature `mga` declarada en `DEPENDENCIAS`. Identificación, sitios y cadena de valor. Armado inicial desde la idea aprobada, los árboles de la última formulación y los componentes del presupuesto. Panel de solo lectura | 0 |
| 2 | Catálogo DNP, coherencia y elegibilidad | Catálogo en la base. Comprobaciones del plan de marco lógico más las de sitios y presupuesto. Reglas de elegibilidad. Todo entra en `revisarRadicacion` y en la validación de formulación, que deja de pedirle esas cosas al LLM | 1 |
| 3 | Hugo trabaja sobre el modelo | Herramientas para proponer y fijar datos con cita. Respaldo con un clic. El ideador entrega el borrador del modelo. Edición del modelo en el panel | 2 |
| 4 | Documentos desde los datos | Marcadores en la prosa, tablas y árboles desde el modelo, plantilla MGA y matriz de riesgos generadas por código, foto al aprobar | 3 |
| 5 | Afectaciones OXI-R | Registro por sitio, `distribucion` en partidas, cálculo de lo acreditado | 1 (puede adelantarse) |
| 6 | Preparación completa | Necesidades, alternativas comparables, operación y mantenimiento, beneficios, riesgos estructurados | 3 |
| 7 | Evaluación y programación | Flujo económico e indicadores en código con `parametros_evaluacion`, sensibilidad, metas por vigencia, fuentes, regionalización calculada, focalización | 6 |
| 8 | Requisitos por etapa y subsanaciones | `exigibleDesde`, `verificaCon` y `exceptuable` en el catálogo. Observaciones de radicación con plazo y respuesta, y nueva foto al responder | 2 |

### Avance

- **Fase 0, hecha el 18 de diciembre de 2026.** Aprobar el documento exige el dictamen favorable
  y no mueve el proyecto. `revisarRadicacion` (`features/radicacion/domain/controles.ts`) tiene los
  tres controles de fase 0 y se ve en la página de Formulación, donde una persona declara el
  proyecto listo (`declararListoParaRadicar`). El tablero ya no permite `en_formulacion → listo`.
  Dos diferencias con lo escrito arriba: la acción que aprueba la formulación no llama a
  `revisarRadicacion`, porque aprobar ya no declara listo y basta con exigir el dictamen
  favorable, y todavía no hay foto del modelo al declararlo listo (llega con
  `versiones_modelo_mga` en la fase 1). El contraste de `contenido/requisitos/oxi_reconstruccion-*.json`
  con los Anexos 5 y 6 no encontró diferencias: cada numeral del anexo tiene su requisito, y los
  que llevan letra sin estar en el anexo o pasan de su último numeral (`OXIRP-11`, `OXIR-13`,
  `OXIR-14`) salen del Manual OXI-R o del Decreto 1389, como dicen sus `_fuentes`. Se quitó el pendiente del README.
- **Fase 1, hecha el 18 de diciembre de 2026.** Feature `mga` con `modelos_mga` y
  `versiones_modelo_mga`, identificación, sitios y cadena de valor, el armado desde la idea, los
  árboles y el presupuesto, y el panel de solo lectura en Estructuración y Formulación (ver
  [Modelo MGA](../producto/modelo-mga.md)). Diferencias con lo escrito arriba: `objetivoId` del
  producto admite null mientras no se sepa qué objetivo atiende, el producto guarda el
  `componenteId` que lo costea (el presupuesto todavía no tiene `productoId`) y la actividad apunta
  a la del cronograma (`cronogramaId`). Los bloques de preparación, evaluación y programación que
  llegan en las fases 6 y 7, y la afectación OXI-R de la fase 5, todavía no están en el tipo. La
  foto se toma al declarar listo y al radicar. La de aprobar la formulación queda para la fase 4.
- **Fase 2, hecha el 18 de diciembre de 2026.** Coherencia (`features/mga/domain/coherencia.ts`),
  catálogo del DNP en la base con sus comprobaciones de código y elegibilidad
  (`features/elegibilidad/`), con sus controles de radicación (ver
  [Modelo MGA](../producto/modelo-mga.md#coherencia)). El catálogo es el Excel oficial del DNP con
  fecha de descarga del 14 de abril de 2025, que entregó el equipo. Diferencias con lo escrito arriba:
  - **La coherencia avisa y no bloquea.** Hasta la fase 3 nadie puede atar un producto a su
    objetivo ni fijar un indicador, y el armado solo ata cuando no hay duda, así que casi todo
    proyecto tendría observaciones sin salida. `MODELO_BLOQUEA` en
    `features/radicacion/domain/controles.ts` se enciende con la edición del modelo.
  - **Los códigos del catálogo no son un control aparte.** Un código que no existe es una
    observación alta de la coherencia y entra en el mismo control, **Modelo MGA coherente**.
  - **La validación del documento todavía no recibe la coherencia del modelo** y el validador sigue
    juzgando la cadena de valor en la prosa: la cadena del documento es texto y no sale del modelo
    hasta la fase 4. Sí recibe la elegibilidad, y el validador dejó de juzgar si el territorio y la
    línea caben en el régimen.
  - **Elegibilidad sin listas que no tenemos.** El listado de municipios de la UNGRD para
    Reconstrucción y la población de los departamentos amazónicos no están en la base: esos casos
    quedan por sustentar, no se adivinan. La meta de un indicador contra las cantidades del
    presupuesto espera a que haya indicadores.

- **Fase 3, hecha el 18 de diciembre de 2026.** Operaciones sobre el modelo
  (`features/mga/domain/operaciones.ts`) que usan Hugo y el panel. Hugo lee y cambia el modelo
  desde cualquier hilo con `leerModeloMga`, `cambiarModeloMga` y `fijarDatoModelo`, con deshacer, y
  una cifra queda con fuente solo si el código comprueba que la cita está en lo leído y trae el
  número. El panel se edita en su sitio, con respaldo en un clic desde los fragmentos del
  expediente. **Modelo MGA coherente** ya bloquea y se suma **Cifras clave del modelo con
  respaldo** (ver [Modelo MGA](../producto/modelo-mga.md)). Diferencias con lo escrito arriba:
  - **El ideador no propone sobre el modelo.** Sigue entregando `PerfilIdea` y el modelo se arma al
    aprobar la idea. Lo que cambia es que la población que trae queda con fuente cuando la fuente
    que escribió nombra un documento del expediente que trae la cifra (`citaDesdeFuente`). Que el
    ideador escriba directo sobre el modelo exige armarlo antes de aprobar la idea y cambiar la
    salida del ideador. Se retoma si el piloto muestra que el perfil y el modelo se contradicen.
  - **Volver a armar conserva lo editado** que sigue teniendo sentido (vínculos, códigos,
    indicadores, sitios y cifras fijadas), pero no lo agregado a mano que no sale de ninguna fuente.
    El panel lo advierte antes.
  - **Hugo no pisa lo confirmado ni lo que tiene fuente**: si encuentra otra cifra, la cuenta y el
    equipo decide. Es la regla de la sincronización, sin una propuesta guardada aparte.
  - El paso 6 de marco lógico quedó integrado con [evidencia automática](../producto/modelo-mga.md#evidencia-automática), migración de citas y pendientes en el panel.

- **Fase 4, hecha el 18 de diciembre de 2026.** El documento técnico guarda bloques `vista` y
  marcadores de cifras que se resuelven con el modelo, el presupuesto y el cronograma al armar el
  PDF, al descargar la fuente y al validar (`features/formulacion/vistas.ts`). Un cambio en el
  modelo o en el presupuesto pone al día el documento en revisión (`actualizar-documento`), la
  coherencia del modelo entra en el dictamen y se toma la foto al aprobar. La plantilla de
  requerimientos MGA toma del modelo la problemática, los participantes, la población, los
  objetivos y la cadena de valor (ver [Formulación](../producto/formulacion.md#documento-al-día-con-los-datos)
  y [Modelo MGA](../producto/modelo-mga.md#documentos-desde-el-modelo)). Diferencias con lo escrito arriba:
  - **Riesgos e indicadores del objetivo general siguen escritos por agentes.** El modelo no tiene
    riesgos hasta la fase 6: la matriz de riesgos y el capítulo de riesgos los siguen escribiendo
    el llenador y el formulador.
  - **La plantilla MGA no es toda del código.** Nombre del proyecto, plan de desarrollo,
    alternativa, análisis técnico y localización los sigue llenando Hugo con la idea, porque el
    modelo no los guarda o la plantilla pide datos que no tiene (región, centro poblado, factores
    de localización). Tampoco se rehace sola al cambiar el modelo: el equipo usa *Volver a llenar*.
  - **El árbol de objetivos es mixto.** El centro y los medios directos salen del modelo. Los fines
    y los medios indirectos los escribe el formulador, porque el modelo no los guarda.
  - **Las observaciones de coherencia van al dictamen sin mandar a redactar otra vez.** Se
    corrigen en el modelo y el documento toma el cambio solo.
  - **El dictamen se compara con el documento resuelto.** Su huella es la del documento con los
    datos, así un cambio de datos deja el dictamen atrasado sin tocar el documento guardado. La
    formulación guarda en `datos` con qué datos se armó su PDF.

- **Fase 5, hecha.** [Afectaciones OXI-R](../producto/modelo-mga.md#afectaciones-oxi-r)
  por sitio, citas verificadas, distribución de las partidas y control para declarar listo.
  La cobertura se calcula sobre los costos directos. No se atribuyen costos transversales
  a los sitios sin una regla de reparto.

- **Fase 6, hecha el 19 de diciembre de 2026.** La preparación entra al modelo: alternativas,
  necesidades con oferta y demanda por año, riesgos por nivel, operación y mantenimiento y
  beneficios, con sus operaciones para Hugo y el panel, sus cifras con respaldo y su coherencia. El
  documento técnico toma del modelo las tablas de alternativas, oferta y demanda, riesgos y
  operación, y la plantilla MGA las hojas Alternativa y Riesgos (ver
  [Modelo MGA](../producto/modelo-mga.md)). Diferencias con lo escrito arriba:
  - **La coherencia de la preparación avisa y no bloquea.** Ninguna de sus observaciones es grave:
    los proyectos que ya existen no la tenían, y bloquearlos la volvería un trámite. Sus cifras
    tampoco entran en **Cifras clave del modelo con respaldo**: respaldar los supuestos es el
    control de la fase 7.
  - **La operación no guarda el compromiso como respaldo.** Guarda quién opera, qué asume y el
    costo anual con su respaldo. El compromiso firmado de la entidad sigue siendo un requisito del
    catálogo, que se verifica en el expediente.
  - **El costo de la alternativa elegida no se guarda.** Es el total del presupuesto. El modelo
    guarda el costo de las descartadas para compararlas.
  - **La alternativa de la idea se siembra al armar.** Con el nombre de la idea, como la del
    proyecto. Riesgos, necesidades y beneficios empiezan vacíos: ninguna fuente los trae
    estructurados.
  - **Las hojas Necesidades e Ingresos y beneficios de la plantilla MGA no se escriben.** No
    tenemos sus celdas verificadas contra el original de la ART. Los beneficios tampoco tienen
    tabla en el documento técnico: entran con el flujo económico de la fase 7.
  - **La matriz del Anexo 8 no cambia.** Es de riesgo de desastres, no la matriz de riesgos de la
    MGA, y la sigue llenando Hugo.

- **Fase 7, hecha el 19 de diciembre de 2026, sin parámetros cargados.** El modelo guarda la
  evaluación (método, año 0, horizonte y parámetros) y la programación (fuentes por vigencia,
  focalización y metas por vigencia), y una feature nueva, `evaluacion-economica`, calcula el flujo a
  precios cuenta, los indicadores de decisión, la sensibilidad, el cuadre de las fuentes y la
  regionalización. El panel, Hugo, el documento técnico y el control **Evaluación económica y fuentes
  de financiación** usan ese mismo cálculo (ver
  [Modelo MGA](../producto/modelo-mga.md#evaluación-económica-y-programación)). Diferencias con lo
  escrito arriba:
  - **`parametros_evaluacion` está vacía.** La estructura y la carga por semilla
    (`contenido/parametros-evaluacion.json`) existen, pero los valores no se cargan de memoria. Hasta
    que el equipo confirme cuáles rigen, la evaluación se muestra como pendiente y el control solo
    bloquea por las fuentes de financiación.
  - **Una sola razón precio cuenta.** La tabla guarda la tasa social de descuento y la razón precio
    cuenta estándar. Las razones por tipo de insumo piden clasificar las partidas del presupuesto, y
    se retoman si el DNP o la ART las exigen.
  - **La inversión se reparte por partes iguales** en los meses del cronograma, y no por el costo de
    cada actividad. No hay valor de salvamento.
  - **Las fuentes que no cuadran bloquean desde ya.** Un proyecto que se declare listo necesita sus
    fuentes por vigencia sumando el total, aunque no haya parámetros.
  - **La regionalización no reparte los costos transversales** entre municipios cuando el proyecto
    tiene varios: no hay una regla de reparto, igual que en la cobertura OXI-R.
  - **La evaluación vive en una feature aparte**, no en `mga`, porque calcula el presupuesto y `mga`
    no puede depender de `presupuesto` (habría un ciclo con `proyectos`).
  - **La plantilla MGA no se escribe con la evaluación.** Sus hojas de beneficios y de evaluación
    siguen sin celdas verificadas contra el original. El documento técnico sí lleva las tablas.

- **Fase 8, hecha el 19 de diciembre de 2026.** El catálogo tiene `exigibleDesde`, `verificaCon` y
  `exceptuable`, las excepciones internas quedan en `excepciones_radicacion` y las observaciones
  de la ART o del ministerio en `observaciones_radicacion`, con su plazo, su respuesta y una foto
  del modelo al responder (ver [Requisitos a lo largo del ciclo](../producto/requisitos.md)).
  Diferencias con lo escrito arriba:
  - **`verificaCon: modelo` todavía no reemplaza al evaluador.** Dice de dónde sale el soporte y
    orienta a Hugo y al equipo, pero el veredicto sigue siendo el que el evaluador lee en el
    expediente. Que el código lo dé con el modelo exige atar cada requisito a una comprobación
    (elegibilidad, cadena de valor, presupuesto), y se retoma requisito por requisito.
  - **La exigencia cambia cómo se cuenta, no lo que se evalúa.** En un proyecto propio, lo que
    falta de un requisito que aún no se exige es pendiente en el panel, en la descarga y en el
    contexto de Hugo. Los controles de radicación siguen exigiendo todo, y aprobar la evaluación
    no depende de los requisitos, como antes.
  - **La primera clasificación sale del entregable** en que se verifica cada requisito, con
    algunas excepciones por nombre, y la carga una migración. Falta que el equipo la revise
    requisito por requisito en el catálogo.
  - **Ningún requisito es exceptuable todavía.** El campo existe y se edita en el catálogo, pero
    marcar cuáles admiten excepción lo decide el equipo.
  - **Devolver con observaciones no es un estado.** El proyecto sigue `radicado`. Las observaciones
    sin responder bloquean volver a declararlo listo y `queFalta` las lista.
  - **La interfaz no se renombró a revisión de requisitos** en todas partes. Los controles ya lo
    dicen así. El paso de Estructuración sigue diciendo Evaluación.

En paralelo, desde la fase 0, el banco de casos de referencia de
[Calidad de los agentes](2026-12-calidad-agentes-proyectos.md), con expedientes anonimizados
aprobados, devueltos y rechazados de **dos o tres tipologías** y no de las catorce líneas. La
métrica principal es la tasa de **falsos cumplimientos** (requisito o dato marcado bien cuando
no lo está), seguida de las contradicciones que se escapan entre entregables.

## Qué se pausa

Agentes nuevos, más proveedores de modelos, más herramientas de búsqueda, mejoras del LaTeX y
del diseño de documentos, funciones conversacionales fuera de
[Hugo conversacional](2026-12-hugo-conversacional.md) y la ampliación de tipologías fuera del
piloto.

## Preguntas abiertas

- ¿Cuáles son las dos o tres tipologías del piloto? La candidata natural es educación (dotación
  e infraestructura), porque es la única con tipologías en `features/catalogos/tipologias.ts`,
  pero decide la cartera real.
- ¿Qué proporción de la cartera actual es OXI-R? Si es la mayoría, la fase 5 va justo después de
  la 1.
- ¿Cada cuánto se actualiza el catálogo de productos e indicadores del DNP? La carga es del 14 de
  abril de 2025 y el Excel dice que los cambios posteriores solo se ven en las plataformas.
- ¿Se carga el listado de municipios de la UNGRD para Reconstrucción? Con él, la elegibilidad
  territorial de OXI-R deja de quedar siempre por sustentar.
- ¿Qué parámetros de evaluación del DNP rigen hoy (tasa social de descuento y razón precio cuenta,
  con la norma o el documento de donde salen) y qué método (costo-beneficio o costo-eficiencia) se
  espera por línea? La fase 7 está hecha y espera esos valores para exigir la evaluación. Se cargan
  en `contenido/parametros-evaluacion.json`, con su fuente, no de memoria.
- ¿Quién es la persona responsable que declara un proyecto listo para radicar?
- ¿En OXI-R el registro va solo por la PIIP o también por la MGA Web? Cambia la vista de la
  fase 4.
