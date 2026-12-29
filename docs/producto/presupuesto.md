# Presupuesto: de dónde sale cada cifra y cómo se suma

Hugo arma el presupuesto en Estructuración (`src/inngest/functions/armar-presupuesto.ts`). El modelo
propone los ítems con sus cifras y su documento, y el código decide qué entra, hace las cuentas
(`features/presupuesto/domain/calculo.ts`) y avisa lo que falta. Los totales no se guardan: el panel, el
Excel, el documento técnico, la cadena de valor y la evaluación económica usan el mismo cálculo. Por qué
va en Estructuración y qué queda por hacer está en
[el plan](../planes/2026-12-presupuesto-y-cronograma-en-estructuracion.md), y lo que se midió con el modelo de
producción, en [Presupuesto con DeepSeek](../archivo/2026-12-presupuesto-con-deepseek.md).

## Precios con documento

Un precio solo cuenta como del expediente si su referencia nombra un documento cargado.
`citaDelExpediente` (`features/presupuesto/domain/cita-expediente.ts`) lo reconoce sin su carpeta, con
otras tildes o sin extensión. Un nombre de una sola palabra dentro de una carpeta necesita la carpeta o la
extensión, porque aparece en cualquier frase.

Lo que Hugo propone sin documento no se usa, y se dice en las observaciones. Los ítems que quedan sin
precio se buscan después con su fuente.

## Cantidades del alcance

Si el equipo confirmó un alcance, las cantidades de lo que está en él salen de ahí y no de los documentos.
Las reglas, y qué pasa con lo que se corrigió a mano, están en
[Alcance](alcance.md#al-volver-a-armar-el-presupuesto).

## Ítems que faltan

Antes de armar los componentes, Hugo lista todo lo que hay que pagar (`porPresupuestar`). El código compara
esa lista con los ítems. Si falta alguno, se lo pide otra vez en un paso aparte y, si sigue faltando, la
primera observación dice que el presupuesto está incompleto y qué falta. Se queda con el intento al que le falte
menos, y uno con ítems siempre le gana a uno vacío. No detecta lo que Hugo tampoco
puso en la lista. Si no hay ningún ítem, el armado falla y se conserva el presupuesto anterior.

## Varias cotizaciones de un ítem

Hugo anota todas las cotizaciones del ítem y dice si su alcance es completo o parcial. Es parcial solo la que
no trae un bien, un programa o un servicio que pide el ítem. La completa **cumple**. Una oferta vencida o de otra marca se usa igual, y se dice que hay que
renovarla. El precio lo pone el código (`features/presupuesto/domain/cotizaciones.ts`), comparando los valores
con su IVA:

- **Educación y justicia:** el **promedio** si cumplen al menos tres proveedores distintos, porque el Anexo 1
  pide el estudio de mercado así. Con menos, va la más barata que cumple y la observación lo dice.
- **Las demás líneas:** la más barata que cumple.

Las demás quedan en el ítem, con su documento y con lo que les falta.

- En la tabla, el equipo abre las otras cotizaciones y elige **Usar esta**. El precio queda como del equipo
  y Hugo no lo cambia al volver a armar.
- Si ninguna cumple, el código no escoge y lo dice.
- Si el precio es el promedio, el ítem muestra todas las cotizaciones. Al elegir una, el promedio queda en la
  lista para poder volver a él.
- **Tope de Colombia Compra:** si el estudio de mercado del expediente trae ese precio, no cuenta como oferta. Queda
  en `topeAcuerdo` y el presupuesto da una alerta alta cuando el precio del ítem lo supera, también si lo escribió el
  equipo. Si una cifra del cuadro sale igual al promedio de las otras, Hugo pudo leer la columna de al lado: el tope no se
  usa y se avisa. Si ningún documento lo trae, no hay con qué comparar y no se avisa. El catálogo que Hugo tiene cargado solo
  cubre [dotaciones escolares](../referencia/precios-acuerdos-marco.md), y tampoco se usa aquí como tope.

## Lo que se coteja con el documento

`features/presupuesto/domain/cotejo-precios.ts` busca cada precio en el texto del documento que cita:

- Si no está, pero sí está con el IVA o mil veces mayor, pone el del documento.
- Si Hugo no cita el documento y solo uno trae esa cifra, pone ese. Si no se sabe, se lo vuelve a pedir en el
  mismo segundo intento de los ítems que faltan.
- Si el renglón dice que el IVA va incluido, eso manda sobre lo que diga Hugo.
- Si el renglón trae el valor, su 19 % y la suma, el IVA va aparte aunque Hugo diga que va incluido.
- Una cotización cuyo precio no aparece no le gana a una que sí. Queda en la lista con esa nota.
- Si el valor es el total de la fila, saca el unitario. La fila lo prueba: trae la cantidad y un unitario que, por
  ella y por los años, da ese total.
- Un precio que no aparece en su documento se vuelve a pedir y, si sigue igual, se avisa. Puede ser una suma
  legítima.
- Un bien o servicio que ya trae un paquete se quita y se deja dicho con su valor. Basta el desglose de la oferta: la
  parte, con una o dos cifras del mismo cuadro, da el precio del paquete. Si no hay desglose, lo decide el modelo en
  una pregunta aparte, y solo si el paquete nombra ese ítem y cuesta más.
- Si nada de eso lo quita y el paquete lo nombra, o Hugo advierte la repetición, avisa con el valor.
- Si va un paquete completo y además dos o más ítems de proveedores que Hugo anotó como parciales de ese paquete, lo
  vuelve a pedir. Si sigue igual, avisa.

Un documento sin texto no se puede cotejar y se deja como vino.

## Flete

Hugo dice si el precio ya incluye la entrega. Si la incluye, el código deja el flete en cero aunque el
expediente traiga cotizaciones de transporte aparte.

## IVA

El presupuesto guarda valores sin IVA y suma el 19 % a los ítems que lo pagan. Hugo no hace esa cuenta:
copia el precio impreso y dice si el IVA va aparte, incluido o no se paga, y el código lo descuenta. Antes de comparar
cotizaciones, `features/presupuesto/domain/iva-documento.ts` coteja cada precio con el subtotal, el IVA y el
total del documento:

- Si Hugo descontó un IVA que el precio no traía, o dejó uno que sí traía, corrige el valor.
- Si marcó sin IVA un precio al que el documento se lo suma, lo marca con IVA.
- Si un archivo trae ofertas de varios proveedores, revisa cada una aparte.
- Si la oferta junta bienes con y sin IVA, deja el total de la fila y no le suma otro.
- Si el documento no trae esas cifras, no toca nada.

## AIU de la obra

La administración, los imprevistos y la utilidad son de los contratos de obra. Los Anexos 13 y 23 los ponen
**dentro de los costos directos** y dicen que un suministro no los lleva.

| Qué | Cómo |
|---|---|
| Sobre qué se calcula | Los ítems con `llevaAiu`. Los planes ambiental, de tránsito y de residuos que el ingeniero suma después no lo llevan |
| Si Hugo no marca la obra, o marca de más | El valor del AIU entre su porcentaje da la base del ingeniero. Si es la suma de todos los ítems, de todos menos uno o de unos componentes, el código marca esos (`marcarObra`). Si no coincide, avisa |
| Porcentajes | Solo los de un documento del expediente o los que escriba el equipo. Hugo no los pone de memoria |
| Redondeo | El ingeniero imprime 19,97 % y el valor exacto. Si coinciden sobre la misma base, la fracción sale del valor |
| IVA | 19 % solo sobre la utilidad. Un ítem con AIU no paga IVA propio |
| Rubro contingente | Su base incluye el AIU, como dicen los anexos. Los imprevistos del AIU son otra cosa |
| Cadena de valor | Cada producto lleva el AIU de su obra como una actividad, igual que en la MGA de Segovia |
| Evaluación económica | Los imprevistos y el IVA tienen fila fija. La administración y la utilidad las clasifica el equipo |

El equipo marca un ítem como **Obra con AIU** en la columna de IVA y cambia los tres porcentajes en la
tabla. En el Excel es un bloque propio, con fórmulas, entre los componentes y los costos transversales.

Avisos:

- `aiu_incompleto`: hay obra y falta un porcentaje. El total queda por confirmar.
- Si el expediente trae el AIU y Hugo lo deja vacío o sin ítems, se le vuelve a pedir y, si sigue igual, una
  observación dice que el total sale bajo.
- Un capítulo de obra sin valor («Cubiertas, global») se le vuelve a pedir y no se busca en internet: cuesta lo que
  sume el presupuesto del ingeniero.
- `aiu_sin_obra`: hay porcentajes y ningún ítem marcado, así que no suma.
- `transversal_duplicado`: el AIU está además como ítem.
- Una observación si el AIU calculado se aparta más de 0,1 % del que trae el documento. Antes se le vuelve a
  pedir: suele ser una sede repetida o un capítulo que falta.

**Límite:** un ingeniero puede calcular el contingente sin el AIU, como en San Rafael. El mismo porcentaje
da entonces más pesos aquí que en su presupuesto.
