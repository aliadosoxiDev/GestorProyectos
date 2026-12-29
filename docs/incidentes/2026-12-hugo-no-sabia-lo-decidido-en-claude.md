# Hugo no sabía lo que el equipo decidió en Claude: seguía con un municipio y unas sedes que ya habían salido

**Fecha:** reportado y diagnosticado el 2026-12-28
**Entorno:** producción
**Impacto:** la dotación TIC de Risaralda (ID MGA 1897046). Lo que Hugo redactara salía con el alcance viejo.

## Síntoma

Sara trabajó los términos de referencia en Claude. Ahí salieron Balboa y una sede de La Virginia, y las
sedes por visitar pasaron de 67 a 46. Nada de eso estaba en el Drive ni en Hugo.

| Dato | Ficha e idea en Hugo | Lo vigente para el equipo |
|---|---|---|
| Municipios | 12 | 11 |
| Sedes con computadores | 176 | 175 |
| Equipos | 2.300 | 2.294 |

Ese mismo día, entre las 12:35 y las 12:57, cuatro mensajes de Sara a Hugo fallaron. El chat le pedía
volver a escribirlos.

## Causa

Son dos fallos independientes que coincidieron.

- **Las decisiones no tenían dónde quedar.** El conector de Claude solo leía, guardaba notas y entregaba
  certificados. Una nota no cambia la ficha, y la memoria hace prevalecer la ficha y el expediente. El equipo
  subió un PDF con el contexto nuevo, pero era un documento más entre 207, casi todos con las cifras viejas.
- **DeepInfra no tenía saldo.** Las trazas de los cuatro mensajes dicen
  `You need positive balance to do inference`. No tuvo que ver con el proyecto ni con lo que escribió Sara:
  a la 1:49 p. m. Hugo le respondió en 24 segundos.

## Solución

- `7640d9d`: el chat dice que Hugo está sin servicio y que repetir el mensaje no ayuda, y el código puede
  avisar por correo. Ver [cuando Hugo no responde](../operaciones/hugo-no-responde.md).
- Fase 1 del alcance vigente: la carpeta Alcance guarda qué cubre el proyecto y quién lo decidió. Hugo y
  Claude proponen el cambio, el código calcula la diferencia y una persona la confirma. Lo confirmado manda
  sobre los documentos. Ver [alcance](../producto/alcance.md).

Se probó en local con DeepSeek y los listados reales del proyecto: tras confirmar los cambios, Hugo respondió
11 municipios, 175 sedes y 2.294 equipos, y corrigió las cifras del Excel viejo.

## Lo que queda abierto

- **El proyecto de producción sigue con lo viejo** hasta que el equipo arme el alcance y lo confirme. También
  hay una tarjeta para rehacer la idea que arrastra el diseño de 306 sedes: no se debe confirmar.
- **Faltan archivos.** El Excel de verificación, de donde sale el paso de 67 a 46, y los términos de
  referencia no están en el expediente. El alcance guarda decisiones, no documentos.
- **Hugo no se entera solo.** Alguien debe pedirle a Claude que proponga el cambio. Falta probarlo con el
  conector en producción.
- **La idea, el presupuesto y la MGA** todavía no toman sus cifras del alcance. Los certificados sí. Es la fase 2
  del [plan](../planes/2026-12-alcance-vigente.md).
- **Balboa en mobiliario.** Salió de TIC porque ya estaba dotado. Falta decidir si sale también del otro
  proyecto, que comparte sedes.
- **El correo por falta de saldo** no se envía hasta poner sus variables en Vercel. La recarga automática de
  DeepInfra depende de la cuenta.

## Lo que enseñó

- **Un documento prueba, no decide.** Si lo decidido solo vive en documentos, el modelo no tiene cómo saber
  cuál manda.
- **Toda herramienta donde trabaja el equipo necesita cómo devolver lo que se decidió**, no solo cómo leer.
- **Un error del proveedor no se le presenta a la persona como si fuera de su mensaje.**
