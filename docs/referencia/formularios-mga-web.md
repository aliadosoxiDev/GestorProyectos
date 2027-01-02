# Formularios de la MGA Web

Qué pide cada pantalla de la MGA Web y cómo responde. Visto el 2 de enero de 2027 en el ambiente de
capacitación, con rol de formulador ciudadano y un proyecto de tipología A - PIIP - Bienes y Servicios.
El pie de la página decía última actualización el 29 de septiembre de 2026. Sirve al
[plan para cargarla desde el Gestor](../planes/2027-01-cargar-la-mga-web.md). Falta Presentar, que se
abre al completar Programación.

## Cómo se comporta

- Cada capítulo tiene su dirección: `/Identification/Id01?ProjectId=…`, `/Preparation/PE05?ProjectId=…&AlternativeId=…`.
- Está hecha con jQuery, Knockout y jqGrid. Un campo se llena con su valor y los eventos `input` y `change`.
- Las secciones son un acordeón: abrir una cierra la otra. Dos secciones de Población repiten los mismos
  `id`, así que un campo se busca dentro de su sección.
- Región, departamento y municipio se cargan uno después del otro. Hay que esperar las opciones.
- Una fila se agrega en un formulario que se abre, se acepta y solo entonces entra a la tabla. El portal
  no deja abrir otro mientras haya uno abierto.
- Nada queda en el servidor hasta Guardar. La respuesta sale en un aviso: «La información fue guardada»
  y, si falta algo, qué falta.
- Cada módulo completo abre el siguiente: Identificación, Preparación, Evaluación, Programación y Presentar. En Preparación, Riesgos exige la cadena de valor, y los demás
  capítulos se pueden llenar en cualquier orden.
- Los botones de opción de «acumulativo» llevan `true` en «No acumulativo». Se escoge por la etiqueta.
- Hay un botón Generar XML, sin probar. Puede servir para comparar lo cargado.

## Proyecto nuevo

| Campo | Límite o lista |
|---|---|
| Proceso | Lista de 103. «Reparación» sale dos veces |
| Objeto | 1.000 caracteres. El nombre se arma solo con proceso, objeto y los lugares de la tabla |
| Localización | Región, departamento y municipio, que es opcional. Admite varias, de diez en diez por página, y no deja repetir |
| Tipo de inversión, tipología | Territorial, A - PIIP - Bienes y Servicios. La tipología se carga según el tipo de inversión |
| Producto principal | Se escoge el sector, que son los dos primeros números del código del DNP, y se filtra la tabla por código |

Las listas que se ven las dibuja la página encima de las del navegador. Si solo se cambia el valor, la pantalla
sigue en «Seleccione»: hay que pulsar la opción dibujada.

Los 32 departamentos y sus municipios se llaman igual que en `contenido/divipola.json`, salvo tildes y mayúsculas.
Bogotá no es departamento: está en Cundinamarca. La MGA tiene además Belén de Bajirá, en Chocó, y Mapiripana, en
Guainía.

## Identificación

| Capítulo | Campos y límites |
|---|---|
| Plan de desarrollo | El programa y la fila del plan nacional los pone la MGA según el producto. Plan, estrategia y programa del departamental y del municipal: 1.500 cada uno. Grupos étnicos: 500 |
| Problemática | Problema central, situación existente y magnitud: 2.000 cada uno. Cada causa y cada efecto: 250 |
| Participantes | Actor y entidad de lista, posición, intereses (200), contribución (2.000). Análisis: 2.500. Si el actor es Otro, el nombre es libre (200) |
| Población | Por cada una: número, fuente (500), y filas de región, departamento, municipio y localización específica (1.000) |
| Objetivos | General: 250. Indicador: nombre (500), unidad de lista, meta, tipo de fuente de lista, fuente de verificación (500). Un objetivo específico por cada causa, también las indirectas: 2.000 |
| Alternativas | Nombre (250) y si pasa a preparación. Rentabilidad, costo eficiencia y multicriterio |

La lista de entidades nacionales trae tres de la ART casi iguales. En la MGA de Segovia se usó «Agencia De
Renovacion Del Territorio - Art».

## Preparación

| Capítulo | Campos y límites |
|---|---|
| Necesidades | Nombre (500), descripciones del bien, de la oferta y de la demanda (400 cada una), unidad, año inicial, año final y último año proyectado. Al agregar el bien sale una fila por año con oferta y demanda |
| Análisis técnico | Resumen de la alternativa: 2.000 |
| Localización | Región, departamento, municipio, área urbana o rural, agrupación, localización específica (1.000), latitud y longitud en grados decimales (12) y 15 casillas de factores. Trae una sección nueva de emergencia, ver abajo |
| Cadena de valor | Ver abajo |
| Riesgos | Nivel, producto o actividad de la lista ya creada, tipo, descripción, efectos y mitigación (500 cada uno), probabilidad e impacto de 1 a 5 |
| Ingresos y beneficios | Tipo, descripción (400), descripción de la cantidad y del valor unitario (250 cada una), unidad y bien producido, con los 363 del catálogo. Después, cantidad y valor unitario en una fila por periodo |
| Préstamos | No aplica: se financia todo con Obras por Impuestos |
| Depreciación | Activo de lista, descripción (500), vida útil, valor y periodo de adquisición |

Los tipos de riesgo son 13 y no son los de `TIPOS_RIESGO`, que siguen la plantilla de la ART: no hay
ambiental, político ni social, y los de origen natural, socio-natural, tecnológico, biológico y humano van
separados, además de sanitarios.

### Situaciones de emergencia

Localización tiene una tercera sección marcada como nueva, «Identificación de situaciones de emergencia», y
entre los factores analizados hay una casilla «Emergencia 2026». La sección advierte que solo se marca si el
proyecto está asociado a los hechos, si la localización está en los territorios de la norma y si cumple las
condiciones de su fuente. En capacitación su lista sale vacía, también con Pereira, así que falta verla en
producción. Puede ser la marca de OXI-R: lo confirma el equipo con la ART. El DNP tiene un video,
`https://mgaayuda.dnp.gov.co/Recursos/Marcacion_MGA_Web_Emergencia_2026.mp4`.

### Cadena de valor

1. **Producto**, uno por lo menos en cada objetivo de causa directa: etapa, producto del catálogo, complemento
   (500), cantidad, zona rural, rural dispersa o urbana, personas beneficiadas, si es acumulativo y
   descripción de los beneficiarios (200). Pide CPC, pero deja aceptar sin él. Avisa qué políticas asocia el
   producto y las lleva a focalización.
2. **Actividad**: solo el nombre (500). La etapa es la del producto. No pidió CIIU ni ruta crítica.
3. **Programar costos**: una tabla de 20 insumos por 31 periodos, del 0 al 30. Cada casilla se abre con un
   clic y se cierra con Enter.

Los 20 insumos tienen el nombre de `contenido/catalogos-rpc-mga.json`, que trae uno más, «Transferencias
corrientes y de capital», que esta pantalla no ofrece. La MGA de Segovia, de la tipología anterior, lo usó.

Nada de esto llega al servidor hasta Guardar, tampoco un borrado.

## Evaluación

| Capítulo | Campos y límites |
|---|---|
| Ver flujo | Lo calcula la MGA. Solo se guarda |
| Indicadores y decisión | Calcula VPN, TIR, relación beneficio costo y costos. Se escoge la alternativa |
| Ver presupuesto | Resumen por periodo y nivel. Se escoge la alternativa y se guarda |
| Alcance | Texto de 2.000 caracteres, obligatorio. Arriba arma una guía con objetivo, producto, indicador y localización, y pide redactarlo con palabras propias |

Son cuatro capítulos y hay que guardar los cuatro para que se abra Programación.

## Programación

Son tres capítulos. No hay pantalla de indicadores de gestión ni de fuentes de financiación, que la MGA de
Segovia sí trae impresas. Falta ver si se piden en Presentar.

| Capítulo | Campos y límites |
|---|---|
| Indicadores de producto | El principal viene puesto. Se editan tipo de fuente (9 opciones) y fuente de verificación (500), y se programa la meta de cada periodo |
| Regionalización | Una fila por localización y periodo. Costo y meta vienen repartidos. Falta escribir los beneficiarios y, con ellos, las características de la población: edad, grupos étnicos, género y población vulnerable |
| Focalización | Cinco secciones: características, políticas con población, políticas sin población, cruce de políticas y resumen |

Regionalización y Focalización se abren al completar Indicadores de producto.

### Construcción de Paz

Con el producto de Segovia la MGA puso sola la política, en «1. Reforma Rural Integral», «1.4. Desarrollo
social: Educación rural». Está en Políticas sin población, con el costo en 0: hay que repartirlo por
localización. La política también pide un indicador y un cruce con otras políticas, que no se llenaron.
