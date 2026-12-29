# Alcance: qué cubre el proyecto

La carpeta **Alcance** guarda la lista de sedes o activos que cubre el proyecto, con su municipio, lo que
recibe cada uno, su concepto y su soporte. El alcance dice qué cubre el proyecto y los documentos prueban
cada dato. Si un documento anterior trae otras cifras, Hugo usa las del alcance y avisa la diferencia.

## Cómo cambia

1. Alguien le cuenta el cambio a Hugo, en cualquier chat del proyecto, o a Claude desde el conector.
2. Hugo o Claude dejan una **propuesta**. Hay dos formas:
   - Desde un Excel del expediente: el modelo solo dice qué columna es cada dato. El código lee las
     filas, compara por código (DANE en educación) y calcula quién entra, sale o cambia.
   - Un cambio puntual: sacar un municipio, una sede o un componente, o corregir una cantidad.
3. Una persona revisa la diferencia en la carpeta y la confirma o la descarta. Puede hacerlo cualquiera
   del equipo, y su nombre queda en el registro. Hasta entonces nada cambia.

Al confirmar también se corrigen los municipios de la ficha, si la propuesta los trae.

## Los tres modos de un Excel

| Modo | Qué hace |
|---|---|
| `completo` | El libro es la lista entera: lo que no está en él, sale |
| `agregar` | Suma sedes o activos y no saca ninguno |
| `actualizar` | Cambia datos de lo que ya está, por ejemplo el concepto tras una visita. Avisa lo que no cruzó |

## Reglas

- El código no adivina. Una cantidad que no es un número, un componente repetido en la misma sede o un
  código compartido por dos sedes devuelven un error y no dejan propuesta.
- Una propuesta solo se confirma si hace exactamente lo que muestra. Dos listados con sedes distintas se
  confirman en cualquier orden. Si otro cambio tocó las mismas sedes, o si la propuesta corrige municipios
  y el alcance ya cambió, hay que pedirla de nuevo.
- La misma propuesta no se repite mientras siga por confirmar.
- Las decisiones no se borran. La carpeta muestra qué cambió, por qué, de dónde salió y quién decidió.
- Con el proyecto listo ya no se cambia. Los municipios de la ficha tampoco, si ya hay una evaluación.

## Qué lo usa hoy

Hugo lo lee en todos los chats del proyecto, y Claude con `leerAlcance`. La idea, el presupuesto, los
certificados y el modelo MGA todavía no salen de aquí: ver el
[plan del alcance vigente](../planes/2026-12-alcance-vigente.md).

El código está en `src/features/alcance/`.
