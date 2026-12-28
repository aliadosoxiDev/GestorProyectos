# Hugo se usa desde Claude por MCP, y desde ahí solo se escriben notas

Decisión vigente desde el 28 de diciembre de 2026. Cómo funciona está en
[el conector de Claude](../arquitectura/conector-claude.md).

## Contexto

Parte del equipo trabaja en Claude y necesitaba ahí los datos de los proyectos. Había que elegir entre
un CLI y un servidor MCP, y decidir cuánto podía cambiar Claude.

## Decisión

- Un servidor MCP remoto dentro de la misma app, con las herramientas de lectura que ya usa Hugo.
- Cada persona entra con su cuenta del Gestor. Supabase Auth es el servidor OAuth.
- Lo único que Claude escribe es una nota, que queda como un chat nuevo del proyecto.

## Por qué

- El equipo usa Claude en la web y en el escritorio. Un CLI exige terminal e instalación.
- Dentro de la app se reutilizan las consultas y sus reglas, sin otro despliegue que mantener.
- Claude llama a los datos y no al modelo de Hugo: no se paga un segundo modelo por la misma consulta.
- Con una cuenta por persona se sabe quién guardó cada nota, y se le puede quitar el acceso solo a ella.
- MCP no garantiza que Claude pida confirmación. Aprobar, evaluar o cambiar el presupuesto se queda en
  la app, donde la confirmación la pone el código.
- La nota va en un chat porque el equipo ya los ve, Hugo los busca y no hizo falta una migración. En la
  ficha o el expediente pasaría por un dato comprobado.

## Lo comprobado

El mismo día, en producción y con una cuenta de Claude Pro: listar los proyectos, responder sobre un
expediente con citas y cálculos de sus tablas, y guardar una nota. No se ha probado con un plan Team ni
con más de una persona conectada.

## Cuándo revisarla

- Si el equipo pide cambiar el proyecto desde Claude. La opción sería que Claude deje una propuesta y
  una persona la confirme en la app.
- Si Supabase cambia su servidor OAuth, que está en beta.
