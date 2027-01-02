# Revisión de la estructura: ¿sirve el gestor para formular OxI y OxI-R sobre la MGA?

Revisión del 19 de diciembre de 2026. Reúne tres revisiones independientes del repositorio y deja
un plan por prioridades. Las tres son estáticas: leen código y documentación, no corrieron
expedientes reales ni contrastaron cifras contra la MGA Web. Cada hallazgo de abajo se comprobó
en el código antes de entrar aquí. Los que no se sostuvieron están en
[Lo que no se adopta](#lo-que-no-se-adopta).

## Veredicto

Las tres revisiones coinciden en lo esencial:

- **La arquitectura de software es buena y no se reescribe.** Stack, features, test de
  arquitectura, Inngest, Zod, tests contra Postgres, control de concurrencia y revisión humana
  se conservan.
- **La arquitectura de formulación todavía no está madura.** El gestor puede producir documentos
  muy convincentes de proyectos que no están bien estructurados. Sirve como apoyo al formulador.
  No sirve todavía para decidir que un proyecto está listo para radicar.
- **Se ha construido más rápido de lo que se ha validado.** Las fases 0 a 8 de
  [Modelo central MGA](2026-12-modelo-central-mga.md) se cerraron entre el 18 y el 19 de
  diciembre. El banco de casos de referencia de
  [Calidad de los agentes](2026-12-calidad-agentes-proyectos.md), pendiente desde el 15, sigue sin
  existir. Hay tests que prohíben un punto y coma en la interfaz y ninguno que diga si un proyecto
  real sale bien.

El riesgo principal no es técnico: son los **falsos positivos**. Un control que dice "cumple"
cuando no se sabe, una relación causa-objetivo que parece completa pero está cruzada, una
afectación acreditada sin nexo con el sismo.

## Principio rector

> Cada peso presupuestado tiene una necesidad demostrada, cada intervención una justificación
> técnica y cada afirmación relevante una evidencia verificable. La ausencia de información nunca
> se convierte en un resultado favorable.

## Hallazgos verificados

### Falsos positivos en los controles de radicación (P0)

| Hallazgo | Evidencia |
|---|---|
| La elegibilidad `por_confirmar` se presenta como cumplida | El control de elegibilidad de `features/radicacion/domain/controles.ts` devuelve `cumple: true` cuando hay reglas por sustentar. En OXI-R pasa siempre, porque el listado de municipios de la UNGRD no está cargado (`features/elegibilidad/domain/elegibilidad.ts`) |
| La afectación OXI-R no comprueba el evento | `AfectacionOxiR.evento` es texto libre (`db/schema/modelos-mga.ts`). La fixture de `features/radicacion/data/flujo-oxi-r.db.test.ts` acredita una inundación y el control pasa. OXI-R es solo para el sismo del 10 de agosto de 2026 (`contenido/requisitos/oxi_reconstruccion-prefactibilidad.json`) |
| La cobertura OXI-R no compara cantidades | `features/radicacion/domain/cobertura-oxi-r.ts` cuenta como acreditada toda la cantidad que una partida reparte a un sitio con afectación. No sabe cuántas unidades se dañaron: 350 pupitres en una sede con 180 afectados pasan enteros |
| Causas, objetivos y productos se atan por posición | `features/mga/domain/armado.ts`: si hay tantos objetivos como causas directas, el objetivo `i` atiende la causa `i`. Igual con productos y objetivos. Un orden distinto deja una cadena de valor cruzada que la coherencia da por completa |
| La evaluación económica piloto no bloquea | Con parámetros `piloto` en `contenido/parametros-evaluacion.json`, el control dice "No bloquea la radicación" |

### El dato existe, pero eso no prueba que sea el correcto (P1)

`Dato<T>` con cita verificada por código es lo mejor del proyecto, pero comprueba que el número
esté en el fragmento, no que mida lo que se dice. "1.200 matriculados, 320 en sedes afectadas,
180 requieren mobiliario": las tres cifras tienen cita y son universos distintos. El dato
necesita semántica: concepto, universo de referencia, cobertura territorial y fecha de corte.

### Todavía hay varias fuentes de verdad (P1)

- `PerfilIdea` (`db/schema/ideaciones.ts`) sigue siendo una lista de textos sin ids, y el modelo
  se arma desde ella al aprobar la idea.
- `armarModelo` toma los árboles de la última formulación: **el documento técnico alimenta al
  modelo y el modelo alimenta al documento.** Una edición de prosa puede cambiar la estructura.
- Al volver a armar se pierde lo agregado a mano que no sale de ninguna fuente.
- El árbol de objetivos es mixto (fines y medios indirectos los escribe el formulador), la
  plantilla MGA la llenan a medias el código y Hugo, y la matriz del Anexo 8 la sigue llenando Hugo.
- Cada producto se crea a partir de un componente del presupuesto (`armarProductos`). Un componente
  no es un producto MGA: un producto puede necesitar varios componentes y un costo transversal sirve a varios.

### La MGA está cubierta en amplitud, no en profundidad (P1 y P2)

- **Alternativas.** Solo la elegida tiene cadena de valor, presupuesto y flujo. Las descartadas
  son nombre, costo y motivo. No se pueden comparar con datos (vida útil, operación, beneficiarios,
  riesgo, plazo) ni se contempla la justificación de alternativa única.
- **Necesidades y presupuesto no están atados.** Hay oferta, demanda y déficit, y hay cantidades
  presupuestadas, pero nada compara unas con otras por sitio.
- **Localización y análisis técnico** no están en el modelo, por eso Hugo los llena en la plantilla.
- **Severidades permisivas.** En `features/mga/domain/coherencia.ts` son `media` y no bloquean:
  sin alternativa, sin alternativa elegida, sin riesgos, sin operador, necesidades sin cifras o sin
  déficit, producto sin indicador, sin población objetivo. No dependen de la fase de presentación.
- **Evaluación económica.** `features/evaluacion-economica/domain/flujo.ts` reparte la inversión
  por partes iguales en los meses del cronograma, la operación es un costo anual plano (sin
  mantenimientos periódicos) y no hay situación sin proyecto frente a con proyecto.
- **Presupuesto.** `features/presupuesto/domain/calculo.ts` aplica IVA del 19 % con un booleano
  (sin 0 %, 5 %, exento ni excluido). El AIU de la obra ya está (ver
  [Presupuesto](../producto/presupuesto.md#aiu-de-la-obra)). Gerencia e interventoría sí están
  modeladas según los anexos.
- **Plantilla MGA.** `features/formatos/domain/plantilla-mga.ts` tiene topes de celdas (5 causas
  directas, 8 participantes, 3 productos por objetivo, 4 actividades por producto) y no escribe
  Necesidades, Beneficios ni Evaluación. Un proyecto que pase los topes pierde datos sin aviso.

### OxI y OxI-R se tratan como dos valores de un mismo formulario (P1)

Comparten la metodología, pero no la razón de ser. OxI parte de una brecha de inversión con reglas
de focalización. OxI-R parte de un daño causado por el sismo dentro del ámbito de la emergencia, y
su riesgo principal es la falta de nexo causal o un alcance improcedente. Hoy la diferencia es qué
catálogo de requisitos se carga y un bloque de afectación por sitio. Falta además vivienda VIS y
VIP en OXI-R (`features/catalogos/lineas-inversion.ts`) y confirmar turismo en Convenio.

### Modelo del proyecto y del producto (P2)

- **Contribuyente y entidad territorial son texto libre** (`db/schema/proyectos.ts`). Sin NIT,
  soportes reutilizables, varios contribuyentes ni cupo por vigencia.
- **El estado del proyecto mezcla etapa y corrida.** `estado_proyecto` (`db/schema/enums.ts`)
  tiene `en_evaluacion` y `en_revision` junto a las etapas, y hay seis máquinas de estado más. El
  valor por defecto es `expediente`, aunque la decisión del 18 de diciembre es que todo proyecto
  entra por Ideación.
- **Tres sistemas de mensajes** (`mensajes_chat`, `mensajes_hilo`, `mensajes_fase`) más
  `memoria_proyecto` y `avances_ideacion` para un mismo asistente.
- **`agentes` depende de 11 features** (`test/arquitectura.test.ts`). Cada cambio de dominio la toca.
- **Alcance.** 20 features y unas 110 mil líneas para un desarrollador. Certificados, biblioteca,
  criterios, chat de cartera, Drive, LaTeX en Render y SearXNG compiten con lo que importa.

## Lo que se conserva

- El principio "el proyecto es datos, los documentos son vistas", y `modelos_mga` como su base.
- `Dato<T>` con respaldo y el cotejo de citas por código. Es el diferenciador comercial: responder
  de dónde sale cada cifra.
- Cálculos y reglas en funciones puras con tests: presupuesto, flujo, elegibilidad, coherencia,
  `revisarRadicacion`. El LLM interpreta, propone y explica. El código decide.
- El catálogo de requisitos por modalidad, opción y fase, con exigencia por etapa.
- El catálogo del DNP y los parámetros de evaluación en la base.
- El registro de afectación por sitio y la distribución de partidas: se profundiza, no se reemplaza.
- Gerencia e interventoría costeadas por personal y los precios de referencia (acuerdos marco,
  APU de gobernaciones).
- La disciplina del repositorio: test de arquitectura, migraciones, `docs:check`, `test:db`.

## Lo que no se adopta

| Propuesta | Por qué no, o no ahora |
|---|---|
| Normalizar todo el modelo MGA y el presupuesto en tablas | La decisión del `jsonb` versionado sigue siendo válida: la foto, el control de concurrencia y la integridad interna con `revisarReferencias` salen baratos. No hay evidencia de colisiones de edición. Se saca a tablas solo lo que tenga ciclo de vida propio o se consulte entre proyectos: contribuyentes, entidades y, si el piloto lo pide, sitios y afectaciones |
| "Las fórmulas de gerencia e interventoría están calcadas del Excel de una firma" | Falso. Siguen los Anexos 13 y 23, como dice `db/schema/presupuestos.ts` |
| Exportar al formato de importación de la MGA Web | No conocemos un formato de importación público. Se mantiene la vista para copiar en la MGA Web y la PIIP. Desde enero de 2027 se trabaja en [llenarla con una extensión](2027-01-cargar-la-mga-web.md) |
| Nueve features nuevas (normativa, necesidades, alternativas, ingeniería...) | Contradice congelar el alcance. Primero se profundiza dentro de `mga`, `presupuesto` y `radicacion`. Una feature nueva se crea cuando el código lo pida, no por adelantado |
| Motores de presupuesto por sector | Correcto como destino, prematuro hoy. Primero obra (AIU) y dotación, que son las del piloto |
| Casos de referencia con tres proyectos OXI-R aprobados | El régimen es de 2026 y puede no haber aprobados todavía. Se usan los que existan y, si faltan, variantes construidas desde un OxI aprobado |

## Plan

Mientras dure este plan no se agregan agentes, features de producto ni proveedores, y el piloto
se limita a **educación: dotación e infraestructura educativa, en OxI y OxI-R**.

### P0. Quitar los falsos positivos

1. **Cuatro estados en todo control:** cumple, no cumple, pendiente de verificar y no aplica con
   justificación. Solo cumple y no aplica permiten declarar listo. `por_confirmar` deja de ser
   `cumple: true`. Lo que hoy queda por sustentar se resuelve con una excepción registrada o con
   el soporte.
2. **Afectación OXI-R con evento fijo y cantidades.** El evento lo pone el régimen, no se escribe.
   La afectación exige el registro de la UNGRD o la certificación OXIRP-03A como evidencia y gana
   activo afectado, cantidad afectada, cantidad solicitada y nexo causal. La cobertura compara la
   cantidad presupuestada por sitio con la afectada y marca la diferencia en pesos. La fixture de
   la inundación pasa a ser un caso que **no** cumple.
3. **Ninguna relación por posición.** El armado deja los vínculos vacíos o como propuesta de Hugo
   pendiente de confirmar. La coherencia no cuenta una propuesta como vínculo.
4. **La evaluación económica piloto exige un contraste externo documentado** para declarar listo:
   el resultado de la MGA Web adjunto al expediente, o una excepción con responsable.
5. **Cargar el listado de municipios de la UNGRD** (Decreto 1261 de 2026, modificado por el 1348),
   con fuente y fecha, para que la elegibilidad de OXI-R decida.

### P1. Una fuente de verdad y datos que significan algo

1. **El modelo nace en Ideación.** El ideador escribe un borrador del modelo y `PerfilIdea` pasa a
   ser una vista. El armado deja de leer árboles de la formulación. Un cambio de un dato sustancial
   en el documento genera una propuesta sobre el modelo, nunca un cambio directo.
2. **Producto y componente se separan.** El producto sale del árbol de objetivos y del catálogo
   del DNP, y el presupuesto dice qué componentes lo costean (muchos a muchos).
3. **Necesidades gobiernan cantidades.** Demanda, oferta útil y déficit por sitio. Una cantidad
   presupuestada por encima del déficit (o de lo afectado, en OXI-R) es una observación con el
   valor en pesos que falta justificar.
4. **Semántica en el dato.** `Dato<T>` gana concepto y universo de referencia. La cita se
   verifica contra el número y la fecha de corte, y la población objetivo no puede ser mayor que la afectada.
5. **Matriz de exigencia por fase** (ideación, prefactibilidad, factibilidad) para las
   observaciones de coherencia, en lugar de severidades fijas. La primera versión es política
   interna de calidad. Luego se ata a los requisitos oficiales.
6. **Contraste de la evaluación económica** con un proyecto real de la MGA Web: inversión por año
   desde el cronograma real, operación por año con mantenimientos periódicos y flujo incremental.

### P2. Profundidad MGA y dominio OxI

1. Alternativas comparables con datos, o alternativa única justificada.
2. Localización y análisis técnico en el modelo.
3. Tarifa de IVA por partida. El presupuesto de obra con AIU ya está hecho.
4. La plantilla MGA avisa cuando un dato no cabe, en vez de perderlo sin aviso, y escribe las hojas que faltan
   cuando sus celdas estén verificadas contra el original de la ART.
5. Contribuyentes y entidades territoriales como tablas, con soportes reutilizables.
6. Reglas de OxI y OxI-R con versión y vigencia. Un núcleo MGA común y reglas propias de cada régimen.
7. Separar la etapa del proyecto del estado de las corridas, con `ideacion` como valor por defecto.

### P3. Hugo como revisor y deuda técnica

1. **Hugo como revisor adversarial.** Una revisión que busca razones fundamentadas para devolver el
   proyecto: contradicciones entre documentos, cantidades sin necesidad, nexo causal de OXI-R,
   la alternativa elegida y los precios. Cada observación con su impacto en pesos y la acción.
   Vale más que mejorar la redacción.
2. **El formulador puede trabajar sin Hugo.** Todo dato del modelo se edita en el panel sin
   pasar por una conversación. Es la prueba de que el producto no depende del modelo de lenguaje.
3. Unificar los mensajes en un solo modelo de hilos.
4. Adelgazar `agentes`: que cada dominio exponga sus herramientas y `agentes` solo las reúna.
5. Revisar qué features accesorias se congelan o se retiran (chat de cartera, criterios,
   certificados, LaTeX propio).

## Cómo sabremos que funciona

El criterio de terminado de cada punto es el banco de casos, no los tests unitarios. Retoma la
primera tarea de [Calidad de los agentes](2026-12-calidad-agentes-proyectos.md):

- Entre cinco y diez expedientes anonimizados con resultado conocido: OxI viabilizados, OxI
  devueltos con sus observaciones, OxI-R con soportes completos y variantes con un defecto
  sembrado (cantidad sin necesidad, afectación de otro evento, causa y objetivo cruzados, soporte
  de otra sede).
- Cada uno se reconstruye en el modelo y se compara campo por campo con su MGA Web y su dictamen.

Métricas, en este orden:

1. **Proyectos declarados listos que no debían.** Tiene que ser cero.
2. Causales de devolución reales que no detecta.
3. Datos interpretados mal (universo, unidad o fecha equivocados).
4. Diferencia de la evaluación económica frente a la MGA Web.
5. Horas de formulador ahorradas por proyecto.

Un sistema que detecta veinte observaciones menores y deja pasar una causal de rechazo no es confiable.

## Preguntas para Aliados Oxi

- ¿Qué expedientes reales, aprobados y devueltos, podemos usar anonimizados? ¿Hay ya algún OxI-R radicado?
- ¿Confirman el piloto en educación, dotación e infraestructura?
- ¿Quién es la persona responsable de declarar un proyecto listo y de aprobar excepciones?
- ¿Qué parte de la cartera es OxI-R?
- ¿Turismo entra en Convenio? ¿Cómo se trata vivienda VIS y VIP en Reconstrucción?
- ¿Con qué proyecto de la MGA Web contrastamos la evaluación económica?
