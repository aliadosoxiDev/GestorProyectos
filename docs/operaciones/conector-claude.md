# Conector de Claude: activarlo y conectar a una persona

Cómo funciona está en [la arquitectura](../arquitectura/conector-claude.md). Sin `MCP_CLIENTES` el
conector está apagado y rechaza todas las llamadas.

## Activarlo en producción

1. En Supabase, *Authentication → OAuth Server*: activa el servidor y pon `/conectar` como ruta de
   autorización. Deja apagado el registro dinámico. La *Site URL* debe ser el dominio de producción.
2. En *Authentication → OAuth Apps*, crea un cliente **público** llamado `Claude` con la URL de
   retorno `https://claude.ai/api/mcp/auth_callback`. Copia su id.
3. En Vercel, agrega `MCP_CLIENTES` con ese id en Production y vuelve a desplegar. Si hay varios ids, el
   de Claude va primero: es el que muestra `/conectar-claude`.
4. Comprueba que Claude pueda llegar: `curl -i -X POST https://<dominio>/api/mcp` debe responder 401
   con `WWW-Authenticate` y `resource_metadata`. Si sale una página de Vercel, Deployment Protection
   está cubriendo el dominio.
5. Prueba con una cuenta y, cuando funcione, anúncialo en Novedades.

## Conectar a una persona

1. La persona entra a la app y abre **Conectar con Claude** en el menú de su cuenta (`/conectar-claude`).
   Ahí están los pasos, la dirección y el id del cliente para copiar.
2. En los [conectores de Claude](https://claude.ai/customize/connectors) agrega un conector personalizado
   con esa dirección, `https://<dominio>/api/mcp`.
3. En la forma de iniciar sesión elige OAuth con su propio cliente y pega el id. El secreto va vacío.
4. Al conectar, entra con su cuenta del Gestor y pulsa **Permitir**.
5. En los permisos del conector, las que leen se pueden permitir siempre. Las que escriben, mejor con aprobación. Claude
   las muestra en dos grupos.
6. Para comprobarlo, pregunta «¿qué proyectos tengo?».

En un plan Team o Enterprise de Claude, quien administra agrega el conector una vez y cada persona
solo lo conecta. El plan gratuito admite un solo conector propio.

El contenido de los expedientes pasa a la cuenta de Claude de cada persona. Antes de conectarla,
revisa en su configuración de privacidad si sus conversaciones se usan para entrenar modelos.

## Al cambiar las herramientas

Si una herramienta nueva no aparece en Claude, desconecta y vuelve a conectar. Quien ya estaba conectado
no vuelve a ver la pantalla de permiso: si el cambio le da a Claude más alcance, avísale.

Las skills no piden nada a la persona en Pro. En un plan Team o Enterprise las enciende quien administra, en la
configuración de conectores de la organización. Si no aparecen el mismo día, hay que esperar: Claude tarda en releerlas.

## Encender o apagar los formularios

Dependen de `MCP_FORMULARIOS`. En Production está en `true` desde el 1 de enero de 2027.

- **Apagarlos:** quita la variable en Vercel y vuelve a desplegar. Todo se sigue confirmando y contestando en la app, y no se
  pierde nada de lo que ya se confirmó.
- **Probarlos:** claude.ai necesita una dirección pública, así que no sirve el entorno local. Las pruebas, con lo que se
  escribe en cada una, están en [el plan](../planes/2027-01-skills-y-formularios-en-claude.md). Usa un proyecto de pruebas:
  lo que se confirma se guarda de verdad.
- **Después de cambiarlos,** desconecta y vuelve a conectar a Hugo en Claude, y abre un chat nuevo.

## Devolver la app a una versión anterior

Las versiones de antes del 1 de enero de 2027 no conocen el cambio de presupuesto completo que guarda Claude. Si hay
alguno, el chat de ese proyecto falla al abrirse. Antes de devolver el deploy, deshaz esos cambios en la app o publica un
arreglo encima. Se encuentran así:

```sql
select hilo_id, id from mensajes_fase where datos->'edicion' @> '[{"tipo":"armado"}]';
```

## Quitar el acceso

- **La persona:** desconecta a Hugo en los conectores de Claude.
- **A una persona:** al borrar su cuenta en Supabase, el conector la rechaza en la llamada siguiente.
- **A todos:** vacía `MCP_CLIENTES` y vuelve a desplegar.

## Probarlo en local

`supabase/config.toml` ya activa el servidor OAuth (requiere reiniciar Supabase). Claude web no llega
a `localhost`, así que se prueba con Claude Code. Registra en Studio un cliente público con la URL de
retorno `http://localhost:3118/callback`, pon su id en `MCP_CLIENTES` y corre:

```bash
claude mcp add --transport http --client-id <id> --callback-port 3118 hugo http://localhost:3000/api/mcp
```

Si después de cambiar `.env.local` la página se recarga sin parar, reinicia `pnpm dev`. El 2 de enero de 2027 pasó también
sin cambiarlo, con un navegador automático y el mensaje «HMR hash mismatch», y no se encontró la causa. Con `pnpm build` y
`pnpm start` no pasa.

## Si algo falla

| Síntoma | Causa probable |
|---|---|
| «Este enlace venció o no es válido» en `/conectar` | Pasaron unos minutos, o el id del cliente no está en `MCP_CLIENTES` |
| Claude no logra conectar | El nombre `MCP_CLIENTES` quedó en el campo del id y el id en el del secreto. En Claude va solo el id |
| Claude conecta y cada llamada da 401 | El id de `MCP_CLIENTES` no es el del cliente que usa Claude |
| «Hugo no pudo hacer esta consulta» | El error completo está en los logs de Vercel, con el prefijo `mcp:` |
