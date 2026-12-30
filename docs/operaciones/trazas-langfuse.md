# Leer las trazas de producción en Langfuse

Sirve para saber qué recibió y qué contestó un agente. Las llaves están en `.env.produccion` (`LANGFUSE_BASE_URL`,
`LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`). Solo se lee, y las llaves no se imprimen. Las trazas traen datos de
los proyectos: lo que se descargue se borra al terminar.

## Consultar

Langfuse Cloud quitó `GET /api/public/traces` en noviembre de 2026 y responde 410. Se usa
`GET /api/public/v2/observations`, con autenticación básica (llave pública y secreta):

- `fromStartTime`: desde cuándo, en UTC. Colombia va cinco horas atrás.
- `fields=core,basic,model,usage,trace_context`: tiempos, tokens y nombre de la traza. Con `io` trae la entrada y la
  salida completas, que pesan.
- `filter`: JSON con condiciones, por ejemplo `traceName` igual a `validar-idea` y `type` igual a `GENERATION`.
- `cursor`: el de `meta` en la respuesta anterior, si hay más páginas.

`sessionId` es el id del proyecto.

## Qué mirar

- **Pocos tokens de salida en poco tiempo** con una entrada grande: el agente contestó sin revisar.
- **El esfuerzo no sale en la traza.** `opcionesAnthropic` solo vale para Claude. DeepSeek razona según `reasoning`,
  y sin él va con `none` (`conRazonamientoExplicito` en `src/lib/ai/models.ts`).
- **El contexto del cotejo** en la entrada del validador: qué trozo del documento respalda cada cifra.

## Medir un cambio en el validador

1. Descarga la entrada de varias validaciones reales.
2. Haz una copia de una idea buena con fallas puestas a propósito. Sin ella no se sabe si el validador mira.
3. Corre cada una al menos cinco veces con el modelo de producción: aun con temperatura 0 las respuestas cambian.
4. Cuenta las fallas que encuentra en la mala y las que inventa en las buenas.

Las corridas gastan saldo de DeepInfra. El caso de diciembre está en
[el validador que aprobaba sin revisar](../incidentes/2026-12-validador-aprobaba-sin-revisar.md).
