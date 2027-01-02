# Cargar la MGA Web con una extensión de Chrome

Trabajo abierto desde el 2 de enero de 2027. El objetivo es que Paula y Sara no tengan que digitar
en la MGA Web lo que ya está en el Gestor.

## Decisión

Una extensión de Chrome lee el proyecto del Gestor y llena la pantalla de la MGA Web que la persona
tiene abierta. La persona entra con su cuenta, revisa, guarda y presenta.

| Camino | Por qué sí o por qué no |
|---|---|
| Importar un archivo | No existe. El DNP dice que el `.dat` fue transitorio y que todo se registra en la web (preguntas frecuentes de 2018, sin nada posterior que lo cambie) |
| Servicios internos del portal | No. No hay API pública, y las condiciones de uso del DNP prohíben la ingeniería inversa |
| Bot que recorre todo solo | No por ahora. Necesita la sesión de la persona en un servidor y se cae completo cuando cambia una pantalla |
| Extensión que llena cada pantalla | Elegido. No ve la contraseña, un cambio del portal daña solo esa pantalla y alguien ve cada cifra antes de guardarla |

## Reglas de la extensión

- No pide, lee ni guarda la contraseña de la MGA Web.
- Solo escribe en los campos visibles. No guarda, no presenta el proyecto y no transfiere.
- No borra ni cambia lo que ya está escrito sin mostrar antes la diferencia.
- Un dato que falta o una opción que no aparece en la lista se dice. Nunca se escoge la más parecida.
- Después de llenar, vuelve a leer la pantalla y la compara con el Gestor.
- Lee una versión fija del proyecto y muestra cuál es, para no mezclar dos versiones en un cargue.

## Lo que se sabe del portal

- Producción: `https://mgaweb.dnp.gov.co`. El 2 de enero de 2027 estaba en mantenimiento.
- Capacitación: `https://mga-temp.dnp.gov.co`, con registro aparte. El DNP borra cada cierto tiempo
  usuarios y proyectos.
- Las dos líneas entran por aquí, en tipología A. OxI ordinario y OXI-R tienen cada una su convocatoria.
- Con el rol de formulador ciudadano, los soportes solo se adjuntan después de escoger la entidad en
  Presentar a una entidad.
- El DNP pide no escribir comillas ni símbolos de grados, minutos y segundos en los campos de texto:
  causan errores (boletín de enero a marzo de 2025).
- Las condiciones generales del DNP prohíben los robots que copian o monitorean el sitio sin
  autorización. No mencionan llenar formularios. Falta preguntarle al DNP antes de usarla en producción.

## Qué dato va en cada capítulo

Los capítulos salen de la MGA impresa de Segovia (BPIN 20260214000020). Los campos de cada pantalla
están en [su referencia](../referencia/formularios-mga-web.md). «Parcial» quiere decir que el modelo tiene el dato principal y no todo lo que
pide el capítulo.

| Capítulo | De dónde sale | Estado | Qué falta |
|---|---|---|---|
| Proyecto nuevo | La ficha y el producto principal del modelo | Listo | Sin modelo, el producto principal lo escoge la persona |
| Plan de desarrollo | `identificacion.alineacion` | Parcial | Estrategia de los planes territoriales. El plan nacional lo pone la MGA según el producto |
| Problemática | `problema`, `causas`, `efectos` | Parcial | La descripción de la situación existente como campo propio |
| Participantes | `participantes` | Parcial | El análisis de los participantes en un solo texto |
| Población | `poblacion` | Parcial | Fuente en texto de cada cifra, región y centro poblado |
| Objetivos | `objetivoGeneral`, `objetivosEspecificos`, `indicadoresObjetivo` | Parcial | Tipo de fuente del indicador. Un objetivo también por cada causa indirecta |
| Alternativas | `preparacion.alternativas`, `evaluacion.metodo` | Listo | |
| Estudio de necesidades | `preparacion.necesidades` | Parcial | Descripción del bien, de la demanda y de la oferta |
| Análisis técnico | `preparacion.analisisTecnico` | Listo | |
| Localización | `sitios`, `factoresLocalizacion` | Parcial | Región, área urbana o rural y la marca de emergencia, si la pide OXI-R |
| Cadena de valor | `preparacion.productos` y el presupuesto | Parcial | Zona urbana o rural de cada producto |
| Riesgos | `preparacion.riesgos` | Parcial | La lista de tipos no es la misma: ambiental, político y social no existen en la MGA Web |
| Ingresos y beneficios | `preparacion.beneficios`, `evaluacion.clasificaciones` | Parcial | Descripción de la cantidad y del valor unitario |
| Flujo e indicadores de decisión | Los calcula la MGA Web | Solo comparar | Se contrastan con `features/evaluacion-economica/domain/flujo.ts` |
| Alcance | `objetivoGeneral`, `objetivosEspecificos`, `preparacion.productos` | Falta | Un texto de 2.000 caracteres, nuevo en esta versión de la MGA |
| Indicadores de producto | `productos.indicadores`, `programacion.metasPorVigencia` | Parcial | Tipo y fuente de verificación |
| Indicadores de gestión | `programacion.indicadoresGestion` | Parcial | Tipo de fuente. La pantalla no aparece en Programación |
| Fuentes de financiación | `programacion.fuentes` | Parcial | Subprograma presupuestal. La pantalla no aparece en Programación |
| Regionalización | `sitios`, `poblacion` | Parcial | Beneficiarios y características de la población por localización y periodo |
| Focalización | `programacion.focalizacion` | Parcial | El reparto del costo en Construcción de Paz. La política y la categoría las puso la MGA según el producto. La exige el Anexo 10 de OxI ordinario |
| Resumen del proyecto | Supuestos de `preparacion.riesgos` | Listo | |

### El costo de las actividades

La MGA pide cada actividad repartida por insumo (mano de obra, materiales, maquinaria y equipo, transporte)
y por periodo. Lo calcula `features/evaluacion-economica/domain/costo-insumos.ts` y suma el total del
presupuesto al centavo. Lo que no se sabe no se reparte: la cadena no se entrega y el panel dice qué falta.

- **Qué ejecuta cada actividad.** Con una sola actividad en el producto, todos los ítems de su componente. Con
  varias, el equipo los elige en Preparación o se lo pide a Hugo. Volver a armar el modelo los conserva.
- **Insumo de cada ítem.** El que tiene clasificado en Evaluación. El IVA va a impuestos y el flete, a transporte.
- **Obra.** Hugo desglosa el ítem con `desglosarInsumo`. El código exige que las partes sumen el valor unitario y
  que cada valor esté en el análisis de precios unitarios citado, o que lo diga el equipo. Sin eso se pide: no se
  reparte con un porcentaje inventado. Si después cambia el precio, el desglose deja de valer y se avisa.
- **AIU y costos transversales.** Son actividades aparte, que pone el código.
- **Periodos.** Por partes iguales en los meses del cronograma, igual que el flujo económico de Hugo. Así la MGA
  calcula los indicadores con las mismas cifras.

## El archivo que lee la extensión

Lo arma el código desde el modelo, el presupuesto y la ficha, sin IA, y no se guarda. Su forma exacta
se cierra con los formularios a la vista. La de la cadena de valor ya la fija
`extension/archivo.js`, con un ejemplo en `extension/ejemplos/biblioteca-inventada.json`. Lleva:

- `formato`: la versión del archivo, para que una extensión vieja avise y no llene mal.
- `proyecto`: id, nombre, línea, fase, versión del modelo y versión del presupuesto.
- `capitulos`: uno por cada fila de la tabla, con sus campos en el orden de la pantalla. Cada campo
  lleva el valor, el código del DNP o del DANE si sale de una lista, y su respaldo.
- `faltan`: lo que la pantalla pide y el Gestor no tiene, por capítulo y en palabras.

## Fases

| # | Fase | Se termina cuando |
|---|---|---|
| 1 | Ver los formularios en capacitación | Cada campo de la tabla tiene su control, sus opciones y su límite anotados |
| 2 | Prueba con la cadena de valor de Segovia | Las 22 actividades quedan escritas en capacitación y el total da 2.578.090.146 |
| 3 | Costo por actividad e insumo en el Gestor. El cálculo está hecho y probado con proyectos inventados | Un proyecto real de dotación y uno de obra suman su presupuesto al centavo |
| 4 | Las demás pantallas y los datos que faltan | Un proyecto completo en capacitación sale igual al del Gestor en el PDF que imprime la MGA |
| 5 | Producción con Paula y Sara | El DNP respondió y las dos cargaron un proyecto real |
| 6 | Soportes en PDF | Si subirlos a mano sigue siendo pesado. La MGA Web ya recibe varios a la vez |

Si la fase 2 no funciona, se para ahí y queda la alternativa de copiar campo por campo desde una vista
del Gestor en el orden de las pantallas.

## Resultado de la fase 2

El 2 de enero de 2027, en capacitación, se llenó el proyecto de prueba 1836577 con los datos de Segovia:
Identificación completa y la cadena de valor con sus 22 actividades. El total guardado dio 2.578.090.146,
igual al de la MGA aprobada, y siguió igual al recargar la página. Las últimas 21 actividades tardaron 13,7
segundos.

- Se hizo desde un navegador controlado, cambiando los campos visibles como lo haría la extensión.
- La parte del AIU que iba en transferencias se sumó a servicios para la comunidad para cerrar el total,
  porque la pantalla ya no ofrece ese insumo. En un proyecto real eso lo decide el equipo.
- Preparación y Evaluación quedaron completas, y de Programación solo Indicadores de producto. El VPN no dio
  igual al de la MGA aprobada. No se buscó la causa.
- El proyecto de prueba quedó sin presentar a ninguna entidad.

## La extensión

Está en `extension/`, sin compilar. El ícono abre un panel lateral con la marca de Hugo que sigue abierto al
cambiar de pantalla en la MGA.

| Pieza | Qué hace |
|---|---|
| `extension/lateral.js` | El panel: lista de proyectos, qué le falta a cada uno y los botones |
| `extension/mensajes.js` | Une el panel con la página. Si el panel se cierra, deja de escribir |
| `extension/nuevo.js`, `extension/cadena.js` | Una por pantalla: la leen, la comparan con Hugo y llenan lo que falta |
| `extension/pagina.js` | Lo que comparten: escribir un campo, escoger en una lista, esperar |
| `extension/mundo.js` | Pulsa los enlaces `javascript:` de la MGA, que Chrome no deja activar desde una extensión. Es lo único que corre junto al código de la página |
| `extension/archivo.js` | Revisa lo que llega, de Hugo o de un archivo de prueba |
| `src/features/cargue-mga/` y `/api/cargue-mga/proyectos` | Lo que Hugo entrega. Solo lectura |

- **Sesión.** Usa la que la persona ya tiene en Hugo en ese Chrome. Las rutas piden `requireUser()` como las demás
  y no tienen permisos para otros sitios. Sin sesión, el panel muestra el botón para entrar.
- **Permisos.** Panel lateral, guardar preferencias, la MGA de capacitación y Hugo. En la MGA escribe y en Hugo solo lee.
- **Qué proyecto es.** Lo reconoce por el ID de la MGA que guarda Hugo o por el nombre. Si no coincide, pide
  confirmarlo una vez y lo recuerda en ese Chrome. En capacitación los ID son otros, así que siempre pregunta.
- **Qué llena.** Proyecto nuevo y la cadena de valor. Lo que ya tiene valor no se toca, y ante la primera sorpresa
  cierra la ventana sin aceptar y dice qué pasó.
- **Proyecto nuevo.** Sale de la ficha, sin esperar el modelo ni el presupuesto, y se compara solo al abrir la
  pantalla. El proceso es la primera palabra del nombre, si está en la lista de la MGA, y el objeto es el resto sin
  la localización del final, que la MGA agrega sola. Lo que no se sabe se dice y queda vacío. Si Hugo ya tiene el ID
  MGA o el BPIN, avisa para no crearlo dos veces.
- **Cuándo entrega Hugo la cadena.** Cuando cada ítem tiene actividad e insumo (ver «El costo de las actividades»).
  Mientras tanto el panel muestra lo que falta. El llenado también se prueba con un archivo en Ajustes de prueba.

### Instalarla y actualizarla

El equipo la descarga en `/extension-mga`, en el menú de la cuenta, con los pasos para instalarla. Para desarrollo se
carga la carpeta `extension` del repositorio.

- **No está en la Chrome Web Store.** Es interna, no sirve sin cuenta en Hugo y cada cambio tendría que pasar por la
  revisión de Google. Cuando se estabilice conviene publicarla como no listada: Chrome la actualizaría solo y
  sobraría el modo de desarrollador.
- **Aviso de versión.** Chrome no actualiza una extensión cargada desde una carpeta. Hugo dice cuál es la última y el
  panel avisa al abrirlo. La persona reemplaza la carpeta y pulsa «Ya la reemplacé».
- **Todo cambio sube `version`** en `extension/manifest.json`. Lo vigila `test/extension-mga.test.ts` con la huella de
  los archivos.
- **`key` en el manifest** deja el mismo identificador en todos los computadores, para no perder lo que recuerda.
- **El modo de desarrollador se queda encendido.** Si se apaga, Chrome desactiva la extensión al recargarla.

| Prueba del 2 de enero de 2027 | Resultado |
|---|---|
| El llenado dentro de la MGA de capacitación, con dos actividades borradas sin guardar | Reconoció 20 iguales, escribió 2 y quedaron 22 iguales en 14 segundos, sin pulsar Guardar |
| La misma pantalla con casos malos | Vio un costo cambiado y no lo tocó, escribió centavos, frenó con un insumo que no existe, avisó de una actividad que sobra y de un proyecto con otro nombre |
| Proyecto nuevo en la MGA de capacitación, con 12 municipios y el código de la extensión puesto en la página | Llenó los 17 datos en 7 segundos sin guardar. Respetó un proceso puesto a mano, y con un municipio o un producto que no existe paró y cerró la ventana |
| Descargada de Hugo sobre una versión vieja | Avisó, se reemplazó la carpeta y quedó la nueva con lo que recordaba |
| Instalada en un Chrome limpio, con Hugo en local y una copia de la pantalla en el dominio de la MGA | Entró con la sesión, listó y buscó, reconoció el proyecto por su ID, escribió 5 actividades de 2 productos, y al cerrar el panel a mitad paró sin dejar ninguna a medias |

El repositorio es público: el ejemplo es inventado y el archivo real de Segovia se guarda fuera.

Falta la combinación de todo: instalada en el Chrome de una persona y contra la MGA real. Si la pestaña de la MGA
queda en segundo plano, Chrome la frena y el llenado va mucho más lento.

## Cómo retomar

1. Probar en el Chrome de Daniel el llenado de Proyecto nuevo y el de la cadena de valor, en capacitación.
2. Seguir con las pantallas de Identificación, que salen del modelo.
3. Preguntar a Paula y Sara qué insumo lleva la parte del AIU que iba en transferencias, y con la ART si OXI-R
   usa la sección de emergencia.
4. Cerrar la fase 3 con un proyecto real de dotación y uno de obra, y ver si Hugo encuentra y copia bien los
   análisis de precios unitarios de un expediente.
5. Preguntarle al DNP antes de agregar producción al `extension/manifest.json`.
