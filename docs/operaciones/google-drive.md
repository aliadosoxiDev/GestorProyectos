# Google Drive: cuenta de servicio para leer las carpetas del expediente

El gestor lee las carpetas de Drive que el equipo vincula a un proyecto con una cuenta de servicio
de Google Cloud, en solo lectura (`drive.readonly`). No hay OAuth por usuario ni tokens que venzan,
y no hace falta la verificación de Google. Quien comparte una carpeta ve con quién la comparte y
puede dejar de compartirla cuando quiera. El comportamiento está en
[Expediente: versiones de documentos y carpeta de Google Drive](../producto/expediente.md).

## Crear la cuenta

1. En Google Cloud, crea o elige un proyecto y habilita la **Google Drive API**
   (*APIs y servicios → Biblioteca*).
2. En *IAM y administración → Cuentas de servicio*, crea una cuenta (p. ej. `gestor-expedientes`).
   No necesita roles en el proyecto de Google Cloud: solo ve lo que le compartan.
3. En la cuenta, *Claves → Agregar clave → JSON*. Se descarga un archivo con `client_email` y
   `private_key`. Guárdalo como secreto: quien lo tenga lee todo lo compartido con la cuenta.

## Configurar el gestor

`GOOGLE_DRIVE_CREDENCIALES` lleva el JSON completo en una sola línea:

```bash
# Local, en .env.local
GOOGLE_DRIVE_CREDENCIALES='{"type":"service_account","client_email":"…","private_key":"-----BEGIN PRIVATE KEY-----\n…"}'

# Vercel: pide el valor y se pega el JSON en una línea. Márcala como sensible en el panel.
vercel env add GOOGLE_DRIVE_CREDENCIALES production
```

Sin la variable, la tarjeta de Drive no aparece y el resto del expediente funciona igual. Con ella,
la tarjeta muestra el correo de la cuenta (`client_email`) para que el equipo sepa con quién
compartir. El cliente está en `src/features/expediente/server/google-drive.ts`.

## Vincular una carpeta

1. En Drive, comparte la carpeta del proyecto con el correo de la cuenta como **lector**. Sirve
   igual para carpetas de Aliados Oxi y de terceros, también en unidades compartidas.
2. En el expediente del proyecto, *Agregar*, *Pegar enlace de Drive* y pega su enlace.

La primera copia corre de inmediato en Inngest. Después se revisa al abrir el
proyecto, cada 15 minutos en horario de trabajo (cada hora el resto del tiempo) o con «Sincronizar ahora». Si la carpeta deja de estar compartida, la tarjeta lo avisa y lo ya copiado se
conserva.

## Selector de carpetas con Google Picker (opcional)

Para evitar que el equipo tenga que compartir manualmente y pegar el enlace, se puede activar el
**Google Picker API** con alcance `drive.file`. Al elegir una carpeta en el selector, el gestor usa
un token temporal del usuario (solo en cookie, sin refresh token) para compartir esa carpeta como
lector con la cuenta de servicio y vincularla automáticamente. La sincronización programada sigue
corriendo con la cuenta de servicio.

1. En Google Cloud, habilita también la **Google Picker API** (*APIs y servicios → Biblioteca*).
2. En *APIs y servicios → Pantalla de consentimiento de OAuth*, configura la app como **Externa**
   con el alcance no restringido `https://www.googleapis.com/auth/drive.file`.
3. En *Credenciales*, crea un **ID de cliente de OAuth 2.0** (Aplicación web) con los orígenes
   autorizados de la app y la URI de redirección `<origen>/api/google-drive/callback` (por ejemplo
   `http://localhost:3000/api/google-drive/callback` y el dominio de producción).
4. En *Credenciales*, crea una **Clave de API** restringida a los referrers de la app y a la
   **Google Picker API**.
5. Configura estas variables en `.env.local` y en Vercel:

```bash
GOOGLE_DRIVE_CLIENT_ID=…apps.googleusercontent.com
GOOGLE_DRIVE_CLIENT_SECRET=…
GOOGLE_PICKER_API_KEY=…
# Opcional: si se omite se calcula como <origen>/api/google-drive/callback
GOOGLE_DRIVE_REDIRECT_URI=
```

Sin estas variables, la interfaz conserva el flujo manual de pegar el enlace. Si un usuario elige
en el Picker una carpeta donde solo es lector y Google no le permite compartirla, el gestor muestra
el correo de la cuenta de servicio con el enlace precargado para pedir el acceso. El módulo OAuth
vive en `src/features/expediente/server/google-drive-oauth.ts` y el hook cliente en
`src/features/expediente/hooks/use-google-drive-picker.ts`.

## Rotar la clave

Crea una clave nueva en la misma cuenta, actualiza `GOOGLE_DRIVE_CREDENCIALES` y borra la anterior
en Google Cloud. El correo no cambia, así que las carpetas siguen compartidas.
