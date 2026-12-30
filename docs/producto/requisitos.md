# Requisitos a lo largo del ciclo: etapas, excepciones y observaciones de la radicación

El catálogo de requisitos son las listas de verificación de la ART por modalidad, opción y fase
(`contenido/requisitos/*.json`, editables en `/requisitos`). El evaluador revisa el expediente
contra la lista del proyecto. Aquí se describe cómo pesa cada requisito según la etapa del proyecto,
cuándo admite una excepción y qué pasa cuando la ART devuelve el proyecto radicado.

## Desde cuándo se exige

Cada requisito tiene dos campos además de los de la lista:

| Campo | Valores | Para qué |
|---|---|---|
| `exigibleDesde` | `ideacion`, `estructuracion`, `formulacion`, `radicacion` | En un proyecto propio, antes de esa etapa lo que falta queda **pendiente** y no incumplido |
| `verificaCon` | `expediente`, `modelo`, `tercero` | De dónde sale el soporte: lo sube el equipo, lo produce el gestor (modelo MGA, presupuesto, documento técnico, formatos) o lo firma otro y solo se puede pedir |

La etapa del proyecto sale de su estado (`etapaDelProyecto` en
`features/evaluaciones/domain/exigencia.ts`): `expediente`, `en_evaluacion` y `en_revision` son
Estructuración, `en_formulacion` es Formulación y desde `listo` se exige todo. Un proyecto
`externo` llega formulado y se le exige todo desde el principio. Uno sin origen, creado antes de
pedirlo, se trata como propio.

El evaluador recibe el alcance que confirmó el equipo y cita hasta 10 soportes por requisito (ver
[Alcance](alcance.md#al-evaluar-los-requisitos) y
[Evaluación por votación](../decisiones/2026-12-evaluacion-por-votacion.md)). La etapa no lo cambia: da su veredicto con el expediente, como siempre. Lo que cambia es cómo se
cuenta (`resultadosEnEtapa`):

- Un `no_cumple` o `parcial` de un requisito que todavía no se exige se muestra como **Pendiente**,
  con "Se exige desde Formulación" debajo. No entra en el porcentaje de cumplimiento ni en
  "Faltan", y tiene su propio filtro en el detalle por requisito y en la descarga.
- La tabla marca con **Gestor** o **Tercero** lo que no es un soporte que el equipo sube sin más.
  El de un tercero dice quién lo expide.
- Hugo recibe en Estructuración los pendientes aparte de lo que no cumple, y `leerRequisitos` le
  da `seExigeDesde` y el origen de cada uno.
- Los controles de radicación exigen todo: al declarar el proyecto listo ya es Radicación. Si lo
  que falta se resuelve más adelante, `queFalta` lo pone en esa etapa y no en Estructuración.

### Clasificación del catálogo cargado

La primera clasificación sale del entregable en que se verifica cada requisito y la carga la
migración `drizzle/0078_requisitos_por_etapa.sql` con los mismos valores de los JSON. Después se
ajusta en el catálogo, requisito por requisito.

| Entregable | Se exige desde | Cómo se verifica | Excepciones |
|---|---|---|---|
| Carta y documentos del contribuyente | Radicación | Tercero | |
| MGA y documento técnico | Formulación | Gestor | El plano de localización es del expediente. La afectación registrada por la UNGRD es de un tercero y se exige desde Estructuración |
| Matriz de riesgos | Formulación | Gestor | El estudio de vulnerabilidad se exige desde Estructuración y es del expediente |
| Presupuesto | Estructuración | Gestor | Los soportes de costos y de mantenimiento son del expediente |
| Estudios y requisitos sectoriales | Estructuración | Expediente | |
| Predio | Estructuración | Tercero | |
| Certificados | Radicación | Tercero | La certificación de afectación por el sismo se exige desde Estructuración |

Un requisito creado en la app arranca en Estructuración y del expediente.

## Excepciones internas

El catálogo tiene `exceptuable`, que por defecto es `false`: lo obligatorio por la norma no
admite excepción. Un requisito que el equipo marque como exceptuable y que no cumpla puede
registrar una **excepción interna** en los controles de radicación, con un motivo de al menos 15
caracteres. Queda en `excepciones_radicacion` con quién la registró y cuándo.

- Con la excepción vigente, el requisito deja de bloquear **Revisión de requisitos** y el control
  la nombra con su motivo.
- Registrar otra para el mismo requisito retira la anterior. Retirarla no la borra: queda con
  quién la retiró.
- Si después alguien quita `exceptuable` del requisito, la excepción deja de valer y el requisito
  vuelve a bloquear.
- Se registran y retiran desde Estructuración hasta Formulación. Desde que el proyecto se declara
  listo quedan fijas.

## Observaciones de la radicación

Cuando la ART o el ministerio devuelven un proyecto radicado, el equipo registra cada observación en
**Observaciones de la radicación**, en la carpeta Radicación: quién la deja, la entidad, la
fecha en que llegó, el plazo para responder si lo dieron y el texto. Quedan en
`observaciones_radicacion`.

- El plazo es el que dio quien observa, en días calendario. La app no lo calcula: avisa cuando
  quedan tres días o menos y cuando venció (`features/radicacion/domain/observaciones.ts`).
- **Registrar respuesta** guarda lo que se respondió y toma una foto del
  [modelo MGA](modelo-mga.md#fotos) con el motivo `responder_observaciones`. Una observación se
  responde una sola vez.
- Solo se registran y responden con el proyecto en `radicado`. Después se siguen viendo.
- Mientras alguna siga sin respuesta, el control **Observaciones de la radicación respondidas**
  bloquea volver a declarar el proyecto listo, y `queFalta` la lista como lo pendiente del
  proyecto radicado.

El proyecto no cambia de estado al recibir observaciones. Si hay que corregir el documento
técnico, el equipo lo devuelve en el tablero de Radicado a Listo y de ahí a Formulación.
