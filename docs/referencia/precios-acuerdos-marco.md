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
  transporte, entrega e instalación incluidos. La minuta lo redondea al peso.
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
precio. El presupuestador toma la mediana de esa fila, sin IVA, con la fecha de actualización del
catálogo. El precio pasa el mismo cotejo de evidencia que los leídos en internet
(`features/presupuesto/server/cotejar-precios.ts`).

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
