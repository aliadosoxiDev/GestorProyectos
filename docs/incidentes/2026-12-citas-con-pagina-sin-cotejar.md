# Las citas con página no se cotejaban: el dictamen reclamaba un número de página y los corchetes llegaban a la MGA

**Fecha:** 2026-12-25
**Entorno:** local (Qwen). El defecto también estaba en producción.
**Impacto:** un proyecto de prueba. No se revisó si alguna idea de producción trae citas de este tipo.

## Síntoma

En la ficha del proyecto de Eje Cafetero, el validador aprobó la idea con esta observación media: "Estas
cifras no están escritas en el documento que se cita: 74 en [2] PRESUPUESTO GENERAL". El presupuesto no
tiene ningún 74 porque la ficha nunca lo dijo: 74 es la página del documento técnico donde está la
población. Hugo, al preguntarle, acertó en que era un falso positivo, pero le atribuyó otra causa.

## Diagnóstico

La idea traía 35 citas con página, como `[1, p. 74, Tabla 71]`, y 16 simples, como `[2]`. Las tres versiones
anteriores guardadas en la base local solo tenían simples: las instrucciones piden `[1]` y `[1, 2]`, y esta
vez el modelo agregó la página por su cuenta.

Tres archivos leían citas, cada uno con su copia del mismo patrón, que solo aceptaba números y comas:

| Dónde | Qué pasaba con `[1, p. 74]` |
|---|---|
| Cotejo de cifras (`cotejo-cifras.ts`) | No la veía. Los 2.948 estudiantes, 146 docentes y 3.094 beneficiarios quedaron sin cotejar, sin aviso |
| La cláusula de la cita siguiente | Se tragaba el texto de la cita que no reconoció, y la página 74 pasaba por una cifra citada a la fuente 2 |
| Textos limpios (`citas.ts` y `mga/domain/armado.ts`) | Los corchetes seguían en lo que reciben formatos y certificados, y llegaron al modelo MGA |

## Solución

Commit `cacf2e7`. `src/lib/citas-fuente.ts` es el único sitio que lee, escribe y borra citas, y separa la
fuente del lugar (página, tabla, numeral). Lo usan la ficha, el cotejo y la MGA. Al corregir o renumerar una
cita se conserva su página, y la pastilla de la fuente la muestra.

Con la idea y los documentos reales, sin el tope de 40 cifras, hay 67 cifras citadas. Se encontraron todas
salvo tres números de decretos, cuya fuente es la tabla de la app y no un archivo. El 74 ya no sale y no
queda ningún corchete en los textos limpios.

## Otras fallas de la misma ficha, corregidas en `079cdbe`

- El resumen del dictamen decía que no había observaciones junto a "1 media": el modelo escribe el resumen
  y el código agrega después su observación.
- El redondeo en millones de una cuenta guardada salía como cifra sin respaldo.
- Población enlazaba la fuente que el propio texto descartaba.
- El costo se veía como "2007429998 - 2809864392".

## Qué no se comprobó

- La pastilla con la página, en pantalla.
- Las ideas que ya estaban en producción. Una que tenga estas citas conserva su dictamen y su MGA hasta que
  se vuelva a validar y a armar.

## Lo que enseñó

- **Un formato que escribe el modelo se lee en un solo sitio.** Con tres copias del patrón, arreglar una
  habría dejado las otras dos fallando.
- **El modelo va a variar el formato aunque la instrucción traiga el ejemplo.** El lector debe aceptar las
  variantes razonables.
- **Lo que un patrón no reconoce debe notarse.** Es la misma lección de
  [el validador que daba por buenas cifras sin respaldo](2026-12-validador-daba-por-buenas-cifras-sin-respaldo.md):
  omitir se lee como comprobado.
- **Una observación absurda merece mirarse.** El 74 era lo único visible de una falla mayor.

## Cómo detectarlo otra vez

- Una observación de cifras sin respaldo con un número pequeño que coincide con una página o una tabla.
- Texto con `[` y un número en el modelo MGA, un formato o un certificado.
