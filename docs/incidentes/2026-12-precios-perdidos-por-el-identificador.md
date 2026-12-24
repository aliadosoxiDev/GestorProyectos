# Al armar el presupuesto con DeepSeek, algunos precios se perdían sin aviso y las cantidades por municipio salían mal

**Fecha:** 2026-12-23
**Entorno:** local, con `IA_PROVEEDOR=deepinfra` (DeepSeek V4.1 Flash) y el expediente de Risaralda. No se
comprobó si pasó en producción, que usa el mismo modelo.
**Impacto:** una partida del acuerdo marco podía quedar sin precio aunque Hugo lo hubiera encontrado, o
cotizarse con un reparto por municipio equivocado.

## Síntoma

- La misma búsqueda de precios a veces volvía vacía: 4 de 12 corridas.
- De 66 muebles en 11 municipios el total era correcto, pero Belén de Umbría salía con 9 y son 11.

## Causa

1. **Identificadores mal copiados.** El modelo encontraba el ítem y el monto, pero escribía mal la
   evidencia o el id. `cotejarPrecios` exige que sean idénticos y descartaba el precio sin decirlo.

   | Se esperaba | Llegó |
   |---|---|
   | `E-553e39c12950` | `E-553e39c12950` seguido del nombre del ítem y «Sin IVA» |
   | `E-a4fb869725a6` | `a4fb869725a6` |
   | `0` | `[0]` |

2. **Conteo a ojo.** El modelo contaba las filas de cada municipio leyendo la tabla.

## Solución

1. `278bbc3`: `limpiarIdentificadores` (`cotejar-precios.ts`) corrige solo el formato antes del cotejo. El
   fragmento tiene que existir y traer el monto exacto, igual que antes.
2. `82db934`: Hugo señala el documento y las columnas, y `reparto-municipios.ts` cuenta en código. Solo
   vale si suma la cantidad de la partida.

Después, los 11 municipios coincidieron con el expediente y 7 de 8 búsquedas trajeron precio. **La que
falló no se diagnosticó.** Cuando pasa, la partida queda sin precio, no con uno equivocado, y al volver
a armar Hugo la busca otra vez.

## Cómo detectarlo otra vez

- Una partida sin precio cuando la traza muestra que `consultar_acuerdo_marco` sí lo devolvió: compara
  la `evidencia` y el `id` de la salida del modelo con los que se le dieron.
- Al pedirle a un modelo que copie un identificador, normaliza el formato antes de comparar y deja
  estricto lo que prueba el dato.
