# Quién entra a la app y quién administra

El acceso lo controla Supabase Auth (Google o correo y contraseña). El registro público está
cerrado y cada persona entra por invitación: cualquier cuenta existente en Supabase Auth puede usar
la app, sin tener que repetir su correo en variables de entorno ni en una lista aparte.

La función `accesoDeCorreo` en `src/lib/auth.ts` revisa que la sesión tenga correo y consulta qué
cuentas tienen permisos de administración (para editar el catálogo de requisitos y la biblioteca de
referencia).

## Dar acceso a alguien nuevo

1. En Supabase, abre *Authentication → Users → Add user → Send invitation* y escribe su correo.
2. La persona abre el enlace del correo, llega a `/login/aceptar-invitacion`, escribe su nombre y
   elige su contraseña. Desde ahí entra con correo y contraseña, o con Google si el correo es de
   Google.
3. Si además debe administrar el catálogo o la biblioteca, agrégala con `rol = admin` en `accesos`
   o en `ADMIN_EMAILS`.

Si la invitación expiró o ya se usó, el login lo dice y basta con enviar otra desde el mismo menú.
Quien olvida la contraseña la recupera sola desde `/login/recuperar`.

### Por qué el correo necesita una plantilla propia

El enlace que trae por defecto el correo de invitación (`{{ .ConfirmationURL }}`) devuelve la sesión
en el fragmento de la URL (`#access_token=…`), que solo ve el navegador. La app abre sesión en el
servidor, así que la plantilla apunta a `/auth/confirm` con `token_hash` y `type=invite`, y esa ruta
canjea el token con `verifyOtp`. La plantilla está en `supabase/templates/invitacion.html`; en local
la carga `supabase/config.toml`.

### Configuración en Supabase remoto

Editar `supabase/config.toml` no cambia el proyecto remoto. En el panel:

- *Authentication → Sign In / Providers*: desactiva **Allow new users to sign up**. Es el candado
  principal: con el registro cerrado, solo entran las cuentas invitadas (incluso con Google).
- *Authentication → Emails → Templates → Invite user*: pega el contenido de
  `supabase/templates/invitacion.html`. El enlace usa `{{ .SiteURL }}`, así que la *Site URL* de
  *URL Configuration* debe ser el dominio de producción. Si aún no hay SMTP propio (Supabase no deja
  editar plantillas sin configurarlo), la pantalla de `/login` también lee `#access_token` y `#error`
  del enlace por defecto y redirige a `/login/aceptar-invitacion`. Ese enlace llega a la raíz y solo
  pasa por `/login` cuando no hay sesión abierta: para probar una invitación desde una cuenta ya
  conectada, abre el enlace en una ventana privada.
- *Authentication → Emails → SMTP Settings*: un SMTP propio. El de Supabase envía muy pocos correos
  por hora.

En local, las invitaciones llegan a Mailpit (`http://127.0.0.1:56324`). Los cambios a
`config.toml` o a la plantilla aplican después de `pnpm supabase:stop && pnpm supabase:start`.

## Quién administra el catálogo y la biblioteca

Una cuenta tiene permisos de administración si aparece en **cualquiera** de las dos fuentes:

| Fuente | Cómo se cambia | Cuándo aplica |
|---|---|---|
| Tabla `accesos` (`rol = admin`) | Table Editor de Supabase | En la siguiente página que se cargue |
| `ADMIN_EMAILS` | Variable de entorno | Al volver a desplegar |

La tabla es la forma normal de dar y quitar permisos de administración; `ADMIN_EMAILS` queda como
respaldo.

## La tabla `accesos`

| Columna | Valor |
|---|---|
| `correo` | En minúsculas y sin espacios. La base rechaza otra forma. |
| `rol` | `miembro` usa la app. `admin` además edita el catálogo de requisitos y la biblioteca. |
| `nota` | Opcional: quién es o por qué tiene rol. |

Para quitar el rol de administrador, cambia `rol` a `miembro` o borra la fila (y quítalo de
`ADMIN_EMAILS` si estaba ahí). Para quitar el acceso completo a la app, elimina o deshabilita el
usuario en *Authentication → Users* de Supabase.

La tabla tiene RLS sin políticas, como todas: la llave pública de Supabase no la lee. El Table
Editor sí, porque entra como `postgres`.

## Sin administradores configurados

Fuera de producción, sin filas `admin` ni `ADMIN_EMAILS`, todas las cuentas pueden administrar. En
producción nadie puede editar el catálogo ni la biblioteca hasta que haya al menos un correo con
`rol = admin` en la tabla o en `ADMIN_EMAILS`.
