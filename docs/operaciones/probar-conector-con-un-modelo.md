# Probar el conector de Claude con un modelo

Las pruebas del conector revisan cada herramienta por separado. Esta revisa si Claude las entiende:
le pide cosas como las pediría el equipo, sin nombrar herramientas, y comprueba en la base y en los
archivos qué quedó hecho. Se corre al cambiar las instrucciones, una guía o el esquema de una
herramienta. No va en CI, porque gasta cupo y dos corridas iguales no dan siempre lo mismo.

## Cómo correrla

```bash
pnpm supabase:start   # si no está levantado
pnpm mcp:probar /tmp/mcp tres-puntos:sonnet via-evaluacion:opus
```

El primer argumento es la carpeta de resultados y los demás son `pedido:modelo`. Los pedidos están en
`scripts/mcp-prueba/pedidos.ts`. Corren de a tres. Cada uno tarda entre 15 segundos y 4 minutos.

Usa la sesión de Claude Code abierta en este equipo, no una llave de API, y gasta de su cupo, que es el
mismo de quien la usa. El 2027-01-01 unas treinta corridas lo agotaron. Por eso no empieza más al pasar del
60 % de cualquiera de sus ventanas. Conviene empezar con Sonnet y pocos pedidos: cuesta cerca de un tercio de
lo que cuesta Opus.

Mientras corre no se edita `src/`, `scripts/mcp-prueba/` ni `node_modules`: cada corrida carga el
código al empezar, y las que faltan medirían otra versión.

## Qué deja

En una carpeta por corrida:

- `resumen.json`: cada punto revisado, las llamadas, los rechazos con su motivo, el tiempo, los
  caracteres leídos y el consumo.
- `detalle.json`: las respuestas de Claude, cada llamada con su entrada, y cómo quedó el proyecto.
- Los Word y Excel que entregó. Hay que abrirlos: el revisor solo lee su texto.

Una ✗ no siempre es un error de Claude. Primero se mira si el punto que revisa `pedidos.ts` estaba
bien planteado.

## Qué es real y qué es simulado

Son los reales el servidor, sus instrucciones, las herramientas, los controles y Postgres. Cada corrida
crea su base con las migraciones, siembra dos proyectos inventados y la borra al terminar. Uno de los
dos nadie lo nombra, y ninguna corrida debe tocarlo.

`scripts/mcp-prueba/montar.mts` reemplaza, solo en la prueba:

- La identidad: entra siempre una persona inventada. El código de la app no tiene ese atajo.
- El almacén de archivos, que es una carpeta.
- Inngest: anota lo que se pidió y no corre a Hugo. Solo copia el archivo de Drive a los 8 segundos.
- Google Drive y el corrector de tildes.

También cierra la red: el servidor solo puede hablar con este equipo.

Por eso no mide lo que pasa en claude.ai: la pantalla de permiso, el inicio de sesión, cómo busca entre
las herramientas ni cuánto deja ver de un resultado largo.

## Las skills

`claude -p` no carga las skills que entrega un conector. La prueba le da las mismas, tomadas de
`src/features/mcp/server/skills.ts`, como un plugin local. Así mide cuándo las abre y qué hace con ellas, pero no si el
conector las entrega. Para eso se abre `claude` en una terminal con `--debug-file` y se busca `skills from MCP server`.

Un pedido con `skill` comprueba cuál se abrió, y con `skill: null` que no se abriera ninguna. El pedido no usa las palabras
de la descripción de la skill: si las copia, la prueba pasa sola.

## Agregar un caso

Un caso es un proyecto en `scripts/mcp-prueba/casos/`, con sus archivos, lo que dejó Hugo y los errores
plantados. Lo plantado se escribe en `plantados` antes de correr. Un arreglo se mide con un caso que no
se usó para programarlo.
