# Proyectos: ficha, cobertura y plazos de revisión

## Quién es quién en la ficha

- **Entidad territorial beneficiaria** (`entidad`): la gobernación, alcaldía u otra entidad que
  recibe la obra o la dotación. No presenta el proyecto, pero expide certificaciones como la de
  sostenibilidad o la de afectación.
- **Contribuyente** (`contribuyente`, opcional): quien financia y presenta el proyecto con
  Aliados Oxi. Muchas veces no se conoce al estructurarlo, así que se agrega después.
- **Nombre y BPIN**: mientras no hay BPIN el nombre es tentativo, porque la MGA asigna el
  definitivo al registrar los objetivos. La app lo marca así en el tablero, en el detalle y en lo
  que reciben los modelos (`features/proyectos/identidad.ts`).

Nombre, BPIN, contribuyente y fecha de radicación se corrigen en cualquier estado desde
**Datos de registro** en el detalle del proyecto. El resto de la ficha solo se edita en borrador.

## Cobertura

Un proyecto cubre un departamento y, opcionalmente, varios de sus municipios (`municipios`, una
lista). Por ejemplo, los 12 municipios no certificados de Risaralda. Con un solo municipio el
asistente ofrece su alcaldía como beneficiaria. Con varios, solo la gobernación (o *Otra entidad*).

## Llenar el formulario con el expediente

En *Nuevo proyecto* se puede subir el expediente antes de llenar nada. Hugo lee los documentos y
llena lo que encuentra: nombre, BPIN, descripción, ubicación, entidad, contribuyente y, si hay
señales claras, la clasificación normativa. Cada campo que llena muestra de qué documento salió y
deja de estar marcado al editarlo. Hugo no sobrescribe lo que escribió la persona: si encuentra
otro valor lo propone en la tarjeta. Los archivos pasan al expediente al crear el proyecto. Detalle
técnico en [la decisión](../decisiones/2026-12-lectura-expediente-en-route-handler.md).

## Plazos de revisión

Al mover un proyecto de *Listo para radicar* a *Radicado* se guarda la fecha de radicación
(`radicadoEn`). Devolverlo a *Listo para radicar* la borra. Desde esa fecha la app encadena los
plazos máximos de cada etapa en días hábiles colombianos, sin fines de semana ni festivos
(`features/proyectos/plazos.ts` y `features/proyectos/dias-habiles.ts`).

| Ruta | ART | ENC | DNP | Total |
|---|---|---|---|---|
| OxI-R prefactibilidad | 2 | 5 | | 7 |
| OxI-R factibilidad | 2 | 8 | 5 | 15 |
| OxI ordinaria prefactibilidad, Fiducia | 3 | 15 | | 18 |
| OxI ordinaria prefactibilidad, Convenio | sin plazo | 15 | | 15 |
| OxI ordinaria factibilidad, Fiducia | 3 | 15 | 10 | 28 |
| OxI ordinaria factibilidad, Convenio | 3 | 15 | 10 | 28 |

Las cifras salen de los manuales operativos de la biblioteca (`data/referencia/textos/`). Dos
salvedades: en Convenio prefactibilidad el manual no fija plazo a la ART, y en Convenio
factibilidad dice "tres (3) días" sin aclarar si son hábiles. La app los cuenta hábiles.

La app no sabe cuándo transfiere cada entidad, así que cada fecha es la máxima si las etapas
anteriores agotaron su plazo. La tarjeta del tablero muestra hasta cuándo va la revisión y la
marca vencida cuando pasa la fecha. El detalle muestra cada etapa con su fuente, y el chat de
cartera recibe la fecha de vencimiento de cada proyecto radicado.
