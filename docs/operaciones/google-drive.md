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
compartir. El cliente está en `src/features/proyectos/server/google-drive.ts`.

## Vincular una carpeta

1. En Drive, comparte la carpeta del proyecto con el correo de la cuenta como **lector**. Sirve
   igual para carpetas de Aliados Oxi y de terceros, también en unidades compartidas.
2. En el expediente del proyecto, *Vincular una carpeta de Google Drive* y pega su enlace.

La primera copia corre de inmediato en Inngest. Después se revisa cada hora, o con
«Sincronizar ahora». Si la carpeta deja de estar compartida, la tarjeta lo avisa y lo ya copiado se
conserva.

## Rotar la clave

Crea una clave nueva en la misma cuenta, actualiza `GOOGLE_DRIVE_CREDENCIALES` y borra la anterior
en Google Cloud. El correo no cambia, así que las carpetas siguen compartidas.
