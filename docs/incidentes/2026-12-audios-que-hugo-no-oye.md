# El equipo dejó las instrucciones en audios y Hugo no los puede oír

**Fecha:** 2026-12-29, encontrado ese día al revisar las trazas de Langfuse
**Entorno:** producción
**Estado:** abierto

## Síntoma

En el proyecto del SENA pidieron ejecutar lo que decía la arquitecta en unos audios que creían haber subido. Hugo
contestó que no los oye y que no había transcripción. Once minutos después volvieron con la transcripción pegada,
hecha por fuera, y desde ahí el trabajo siguió bien.

## Causa

El expediente no admite audio (`TIPOS_PERMITIDOS`): el selector no lo ofrece y la subida lo rechaza. De Drive se omite como
"Tipo de archivo no admitido". No quedó registro de por qué creyeron que habían subido los audios.

## Qué hacer mientras tanto

Pegar la transcripción en el chat o subirla como texto. Hugo ya la pide cuando le hablan de un audio.

## Lo que falta decidir

Transcribir al subir y guardar el texto como el de cualquier documento. Hay que elegir proveedor y costo, y decidir si
las notas de voz del equipo pueden salir a un tercero.
