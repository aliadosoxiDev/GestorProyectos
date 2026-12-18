# Certificados de la entidad territorial: Hugo los redacta con el expediente

La pestaña **Certificados** del proyecto (`/proyectos/[id]/certificados`) reúne los certificados
que firma la gobernación, la alcaldía o su secretaría de planeación para radicar ante la ART. No
depende de la etapa: Hugo los redacta con lo que haya en el expediente, la ficha y, si existen, la
idea aprobada y el presupuesto. Cada uno queda en el expediente en Word, con un anexo en Excel si
lo lleva, como si alguien lo hubiera subido.

## Qué certificados

Los define `CERTIFICADOS_OXI_R` en `features/certificados/domain/catalogo.ts`, con el requisito que
cubren (numerales 3 y 12 de la lista de verificación de factibilidad OXI-R, Anexo 6) y la guía de
cómo se redacta cada uno:

- **Afectación**, del representante legal: ámbito territorial del Decreto 1261 de 2026, decreto de
  calamidad, activos afectados, diagnóstico de daños contado en las tablas del expediente, activos
  sin soporte individual en la UNGRD, relación causal con el sismo y soportes. Lleva un anexo con
  la relación completa de activos o sedes.
- **Planeación**: riesgo no mitigable, uso del suelo y concordancia con los planes de desarrollo.
- **Precios**: los precios del proyecto son los de la región, con la tabla por componente. Usa el
  presupuesto armado si existe.
- **Único**, del representante legal: financiación exclusiva por Obras por Impuestos, no
  concurrencia de fuentes, destinación al uso público y sostenibilidad.

Por ahora solo hay certificados para Reconstrucción. En la modalidad ordinaria la página remite a
*Formatos del expediente* en Ideación, que llena los modelos de la ART. En Reconstrucción esa
sección ya no llena los certificados del gobernador, el alcalde ni planeación (`formatosDelProyecto`).

## Flujo

1. *Redactar certificados* (`redactarCertificados` en `features/certificados/actions.ts`) deja en
   cola los del proyecto, o uno solo con *Rehacer*, y manda `certificados/solicitados`. El equipo
   puede escribir indicaciones para Hugo (el nombre oficial en la MGA, el ID, quién firma): se
   guardan con cada certificado y mandan sobre la ficha.
2. La función de Inngest `redactar-certificados` redacta cada certificado en un paso propio y a la
   vez. Si uno agota sus reintentos queda `fallido` sin detener a los demás.
3. Por cada certificado (`server/redactar-certificado.ts`), el agente
   (`server/agente-certificador.ts`) primero lee: busca en el expediente, lee tablas completas,
   cuenta en código con `calcularTablasExpediente`, consulta la biblioteca y, con tope de tres,
   internet (el plan de desarrollo o el acuerdo del POT). Después entrega el certificado en una
   llamada aparte con salida estructurada (`certificadoRedactadoSchema` en `schemas.ts`), como el
   investigador de Ideación. Si entrega numerales sin texto ni tabla, el paso falla y se
   reintenta (`certificadoSinCuerpo` en `domain/redactado.ts`).
4. El código arma el Word (`server/docx-certificado.ts`): membrete y pie con el ID MGA, recuadro
   amarillo con la nota para la entidad, ficha del proyecto en tabla, numerales con sus tablas y
   viñetas, firma y renglón de quién proyectó. Lo que Hugo dejó entre corchetes sale resaltado en
   amarillo para que la entidad lo complete.
5. Si el certificado lleva anexo, Hugo lo define mientras lee: `verHojasExcel` le muestra las hojas
   y los encabezados reales del libro, y `definirAnexo` prueba de qué hoja y columnas se copian las
   filas y, si otro libro las completa (p. ej. coordenadas por sede), por qué columnas clave se
   unen. Si algo no cuadra le devuelve el error con los encabezados reales para que corrija. Se usa
   la última definición que funcionó, así que el anexo nunca sale con columnas inventadas. El
   código (`server/anexo-excel.ts` y `domain/anexo.ts`) lee el Excel original, no el texto
   extraído, que redondea los códigos DANE de 12 cifras, y copia todas las filas con una columna
   vacía para que la entidad las valide. Si Hugo no logra definirlo, el certificado sale igual y
   el motivo va a lo que falta. Con el anexo definido, `contarEnAnexo` cuenta sus filas por
   municipio y por estado (soporte, habitabilidad): las tablas del certificado salen de ahí y
   cuadran con el anexo.
6. Al terminar se pide la extracción del texto de los documentos nuevos, para que el chat y el
   evaluador los lean.

## Dónde queda

Tabla `certificados`, una fila por tipo y proyecto: estado (`pendiente`, `redactando`, `listo`,
`fallido`), indicaciones, el Word y el anexo en el expediente, el contenido que redactó Hugo, lo
que falta, los documentos que leyó, modelo y consumo de tokens. Rehacer un certificado deja el
documento nuevo como versión siguiente del anterior. Si alguien lo quitó del expediente, crea uno
nuevo.
