# Honorarios de las gobernaciones en SECOP II

El presupuestador y los agentes con búsqueda consultan con `consultar_honorarios` cuánto pagan las
gobernaciones a sus contratistas de prestación de servicios. Sirve de referencia para el valor mensual
de los cargos de los equipos de gerencia e interventoría.

## Cuándo sirven

Solo son precio de referencia en proyectos de mobiliario educativo, la tipología *Mobiliario escolar y
menaje*. Lo definió el equipo en diciembre de 2026. En los demás, o si la ficha no tiene tipología:

- Al armar el presupuesto, los cargos de gerencia e interventoría que no traen valor en el expediente
  quedan vacíos y una observación pide cotizarlos. Tampoco se recuperan los que Hugo buscó antes.
- Un presupuesto ya armado con esos honorarios lleva la alerta `honorarios_sin_cotizacion`.
- En los chats, Hugo da la cifra solo como orientación (`REGLA_HONORARIOS`).

La condición está en `admiteHonorariosDeReferencia` (`src/features/catalogos/tipologias.ts`).

## Por qué de SECOP II

Las gobernaciones no publican su tabla de honorarios, pero sus contratos la dejan ver. En Risaralda,
de unos 4.800 contratos firmados en un año, la mayoría de los profesionales cobra 3.345.000,
3.716.000 o 4.132.000 al mes, y los especializados 4.979.000, 5.532.000 o 5.820.000. Son los escalones
de su tabla interna, y salen igual en los demás departamentos.

## Qué devuelve

`src/lib/ai/herramientas/honorarios.ts` consulta en vivo el conjunto de contratos de SECOP II (jbjy-vk9h) en Datos
Abiertos, sin guardar nada:

- Los contratos de prestación de servicios con **personas naturales** de la gobernación del
  departamento del proyecto, firmados en los últimos doce meses. La gobernación se reconoce por su NIT,
  con y sin dígito de verificación, en `GOBERNACIONES`.
- El honorario mensual de cada uno: el valor dividido por la duración, con los días a 30 por mes. Se
  descartan los de menos de un mes.
- El nivel, según el objeto del contrato: especializado, profesional, técnico o tecnólogo, o apoyo a la
  gestión.
- Por nivel: percentiles 10, 50 y 90, y los honorarios que más se repiten en los contratos pactados por
  meses, que son los escalones de la tabla.
- Con un cargo: lo mismo para los contratos cuyo objeto lo menciona y los ocho más recientes, con su
  identificador y su enlace a SECOP. No incluye el nombre ni el documento del contratista.

El cargo se busca por la raíz de cada palabra y con las vocales como comodín, para cubrir género,
número y tildes (trabajador y trabajadora, técnico y tecnico). La tabla general de cada gobernación
queda en memoria seis horas.

## Límites

- Tolima, Guainía, Guaviare, Vaupés y Vichada casi no publican contratos en SECOP II. Para ellos la
  herramienta pide un departamento vecino como referencia.
- Antioquia publica pocos (unos 200 al año) y la herramienta avisa cuando la muestra es pequeña.
- El nivel por palabras del objeto es aproximado: un contrato que no dice profesional queda como apoyo
  a la gestión aunque lo sea.
- Son honorarios de contratistas, sin prestaciones ni factor multiplicador. El presupuesto aplica el
  factor aparte.
