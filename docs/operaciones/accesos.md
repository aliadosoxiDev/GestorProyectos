# Quién entra a la app y quién administra

El login lo hace Supabase Auth (Google o correo y contraseña), pero cualquier cuenta de Google
puede crear su usuario allí. Quién usa la app lo decide la app, en `accesoDeCorreo` de
`src/lib/auth.ts`, al volver del login (`src/app/auth/callback/route.ts`), al entrar con contraseña
y en cada `requireUser()`.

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
