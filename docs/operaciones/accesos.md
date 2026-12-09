# Quién entra a la app y quién administra

El login lo hace Supabase Auth (Google o correo y contraseña). Las cuentas no se crean solas: el
registro público está cerrado y cada persona entra por invitación. Aparte, quién usa la app lo
decide la app, en `accesoDeCorreo` de `src/lib/auth.ts`, al volver del login
(`src/app/auth/callback/route.ts`), al aceptar la invitación (`src/app/auth/confirm/route.ts`), al
entrar con contraseña y en cada `requireUser()`.

## Dar acceso a alguien nuevo

1. Agrega su correo a la tabla `accesos` (ver abajo). Sin esa fila, la invitación no le sirve.
2. En Supabase, abre *Authentication → Users → Add user → Send invitation* y escribe el mismo correo.
3. La persona abre el enlace del correo, llega a `/login/aceptar-invitacion`, escribe su nombre y
   elige su contraseña. Desde ahí entra con correo y contraseña, o con Google si el correo es de
   Google.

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

- *Authentication → Sign In / Providers*: desactiva **Allow new users to sign up**. Email y Google
  quedan activos: con el registro cerrado, Google solo deja entrar a cuentas que ya existen.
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

## Dónde se configura

Un correo entra si lo permite **cualquiera** de las dos fuentes:

| Fuente | Cómo se cambia | Cuándo aplica |
|---|---|---|
| Tabla `accesos` | Table Editor de Supabase | En la siguiente página que se cargue |
| `ALLOWED_EMAILS`, `ALLOWED_EMAIL_DOMAINS` y `ADMIN_EMAILS` | Variables de entorno | Al volver a desplegar |

La tabla es la forma normal de dar y quitar acceso. Las variables quedan como respaldo, para que
alguien pueda entrar aunque la tabla esté vacía o mal escrita. Conviene dejar en `ADMIN_EMAILS` al
menos un correo de confianza.

## La tabla `accesos`

| Columna | Valor |
|---|---|
| `correo` | En minúsculas y sin espacios. La base rechaza otra forma. |
| `rol` | `miembro` usa la app. `admin` además edita el catálogo de requisitos y la biblioteca. |
| `nota` | Opcional: quién es o por qué tiene acceso. |

Para quitar el acceso, borra la fila. Si el correo también está en las variables o su dominio en
`ALLOWED_EMAIL_DOMAINS`, sigue entrando: hay que quitarlo también de ahí. Lo mismo con `admin`: un
correo de `ADMIN_EMAILS` es administrador aunque la tabla diga `miembro`.

La tabla tiene RLS sin políticas, como todas: la llave pública de Supabase no la lee. El Table
Editor sí, porque entra como `postgres`.

## Sin nada configurado

Fuera de producción, sin filas ni variables, todos entran y todos administran. En producción nadie
entra hasta que haya al menos un correo en la tabla o en las variables.
