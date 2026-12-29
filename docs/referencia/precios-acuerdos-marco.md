# Precios de acuerdos marco de Colombia Compra Eficiente

El presupuestador y los agentes con búsqueda consultan el catálogo del **Acuerdo Marco de Precios
Dotaciones Escolares III** (CCE-SNG-AMP-001-2024) con la herramienta `consultar_acuerdo_marco`,
sin gastar búsquedas en internet. Las fuentes son el
[minisitio del acuerdo](https://www.colombiacompra.gov.co/archivos/portfolio-item/dotaciones-escolares-iii),
su catálogo en Excel y el Anexo 3 de regiones y zonas de entrega.

## Qué trae

- 351 ítems con precio, en siete segmentos: mobiliario escolar, mobiliario de cocina, residencias
  escolares, menaje y equipos de cocina, mobiliario administrativo, mobiliario SED de Bogotá y
  mobiliario de enfermería. Cada ítem es un **ambiente** (aula, laboratorio, biblioteca o comedor
  completo, con su composición), un **conjunto** o un **producto** suelto.
- Un precio por proveedor (24 en total), región y zona. Es el **precio techo antes de IVA**, con
  transporte, entrega e instalación incluidos. Se guarda con decimales, como lo usa el simulador, y
  la consulta lo muestra al peso.
- La región propia de cada departamento (1 a 7) y la zona de entrega de cada municipio en su región
  y en la Región 8 Nacional (zona 1 ciudades principales, 2 intermedias, 3 de difícil acceso). Bogotá
  suma la región SED, que solo tiene el segmento 6.

El catálogo original en Excel se sube también a la carpeta **Precios de referencia** de la biblioteca,
para que el equipo lo abra y Hugo lo encuentre al buscar.

## Cómo se usa

`src/lib/ai/herramientas/acuerdos-marco.ts` ubica el municipio, busca los ítems por palabras o por código y
devuelve hasta seis, cada uno con un identificador de evidencia. Por cada región que llega al
municipio da el mínimo, la mediana y el máximo, y suma una fila con **todas las ofertas del
municipio**. Ahí un proveedor que está en su región y en la nacional cuenta una vez, con su menor
precio. El presupuestador toma primero la mediana de esa fila, sin IVA, con la fecha de actualización del
catálogo, y al guardar la cambia por el precio del simulador (ver [En el presupuesto](#en-el-presupuesto)). El precio pasa el mismo cotejo de evidencia que los leídos en internet
(`features/presupuesto/server/cotejar-precios.ts`), que antes corrige el formato del identificador
([incidente](../incidentes/2026-12-precios-perdidos-por-el-identificador.md)).

## El simulador

Colombia Compra publica en el minisitio un simulador en Excel con macros. `cotizarSimulador`
(`src/features/expediente/server/herramienta-simulador.ts`), en los chats del proyecto, hace la misma
cuenta y, si el equipo lo pide, entrega ese archivo con la solicitud llena.

**La cuenta** (`src/lib/ai/herramientas/simulador-acuerdo-marco.ts`), tomada de las macros de la versión 15:

1. Una cotización es de un segmento y una región. Hugo separa el pedido por segmento y cotiza en
   cada región que sirve a todos los municipios: la del departamento y la Región 8 Nacional. Usa la
   del departamento aunque cueste más, y la nacional solo si allí nadie ofrece todo el pedido o los
   municipios son de regiones distintas. Siempre muestra el total de la otra. No conocemos una norma
   que obligue a una de las dos, y Hugo no explica por qué una sale más barata: el catálogo no lo dice.
2. Solo compiten los proveedores que ofrecen **todos** los ítems en todas las zonas del pedido. Gana
   el de menor total. No es el más barato de cada ítem ni un promedio.
3. Los gravámenes se cargan dividiendo: precio / (1 - porcentaje). Es el «Precio Máximo».
4. El IVA es el 19 % del subtotal. Cada paso se redondea a centavos.

Hugo declara de dónde salen las cantidades (`origenCantidades`): del alcance vigente, que el código comprueba
(ver [alcance](../producto/alcance.md#al-cotizar-en-el-simulador)), o del equipo. Si el equipo no las dio, no las
confirmó ni pidió tomarlas del expediente, y el alcance no las trae, la herramienta no cotiza y Hugo pregunta.

También declara si el ítem es lo que pidieron (`correspondencia`). Con uno solo parecido no cotiza: muestra los más
cercanos y el equipo elige. El catálogo, por ejemplo, tiene muebles de almacenamiento y ninguno que cargue portátiles.

Si el equipo cambia una cotización que ya tenía ("¿y si son 25?"), Hugo manda sus datos en `anterior`.
La herramienta conserva esa región, calcula la diferencia con IVA y avisa si el pedido nuevo perdió un
ítem. Otra región solo se usa si el equipo la pide.

### En el presupuesto

Al armar el presupuesto, `cotizarAcuerdoMarco` (`src/features/presupuesto/server/cotizar-acuerdo-marco.ts`)
hace esa misma cuenta con todas las partidas del acuerdo marco:

- El ítem sale del fragmento del catálogo que citó Hugo y queda en `codigoAcuerdo`. El precio es el del
  proveedor de menor total del segmento, en la región del departamento, sin estampillas.
- Se cotiza justo antes de guardar, con las cantidades del equipo. Un precio del expediente, del equipo
  o estimado no se toca. Si el equipo cambia una cantidad después, hay que volver a armar para cotizar
  otra vez.
- Las cantidades por municipio salen del reparto entre sitios o, si no hay, de una
  tabla del expediente: Hugo señala el archivo y las columnas y el código cuenta (`porMunicipio`). Solo
  vale si suma la cantidad de la partida. Si el precio cambia por zona, el valor unitario es el promedio ponderado.
- Sin ese reparto se cotiza solo si la región cobra lo mismo en todos los municipios. En
  Risaralda, Pereira, Dosquebradas y Santa Rosa de Cabal son zona 1 y los demás zona 2.
- Lo que no se puede cotizar conserva la referencia y queda en las observaciones, con el motivo.

**El archivo** (`src/lib/documentos/llenar-simulador.ts`). Sale del simulador vacío que el equipo sube a la
Biblioteca: un `.xlsm` con «dotacion escolar» en el nombre, el más reciente. Hugo conserva las macros y llena:

- `SolCotizacion`, con una entrega por municipio o sede.
- `ResumenCotizacion`, con precios, IVA y total por entrega, como los deja la macro. Agrega el
  proveedor y el total de todas las entregas, que el simulador solo calcula en una hoja oculta. Así se
  lee en Google Sheets y en Excel en el navegador, que no ejecutan macros.
- `L3`, la hoja oculta de las listas desplegables, para el segmento y la región cotizados.

Los valores los calcula Hugo. Para la cotización oficial hay que abrirlo en Excel de escritorio, habilitar
las macros y oprimir el botón que la genera, que reescribe el resumen. La hoja `Cotizacion` queda vacía hasta
entonces. El total de las entregas toma el IVA sobre la suma de los subtotales y puede diferir en
centavos de la suma de los totales. Los datos de la entidad que no se conocen quedan vacíos y Hugo los nombra,
porque ese botón los exige.

Si el archivo trae otros precios, otra zona para un municipio u otra forma, no se llena y Hugo lo
dice: hay que actualizar el catálogo. La versión 15, del 19 de noviembre de 2026, trae los mismos
precios que el catálogo de febrero.

## Actualizar

Colombia Compra ajusta el catálogo cada año por IPC y TRM y publica un comunicado en el minisitio.
Con un catálogo nuevo:

1. Cambia `CATALOGO` y `ACTUALIZACION` en `scripts/acuerdos-marco.ts`.
2. Corre `pnpm acuerdos:actualizar`, que descarga los dos libros y reescribe
   `contenido/acuerdos-marco/dotaciones-escolares-iii.json`. También acepta una carpeta con
   `catalogo.xlsx` y `anexo3.xlsx` ya descargados.
3. Si falla porque un municipio del Anexo 3 no está en la DIVIPOLA, agrégalo a `MUNICIPIOS_ANEXO`
   (el anexo trae la ü y la ñ mal codificadas en varios nombres).

Nuevo Belén de Bajirá (Chocó) no tiene zona en el anexo, así que la herramienta responde que no la
encuentra.
