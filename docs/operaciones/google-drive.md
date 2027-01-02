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

## Cuándo puede el gestor leer una carpeta

El gestor lee con la cuenta de servicio, no con la de quien vincula. Dos personas pueden vincular
carpetas de cuentas distintas en proyectos distintos sin afectarse. Cada proyecto admite una carpeta.

| Cómo está la carpeta | Qué pasa al vincularla |
| --- | --- |
| Dentro de una carpeta madre compartida con la cuenta de servicio | Entra directo. Es lo recomendado para expedientes propios |
| Compartida con la cuenta de servicio como lector | Entra directo |
| Acceso general en «Cualquier persona con el enlace» | Entra directo, sin compartirla con nadie más |
| Privada y vacía, elegida en el selector | El gestor la comparte solo |
| Privada y con archivos | Google no deja compartirla con el permiso del selector. Se usa **Dar acceso a Hugo** o se comparte a mano |
| La persona solo es lectora y la carpeta es privada | El dueño o un editor debe compartirla |

**Accesos directos.** Compartir la carpeta no comparte lo que está en otro lugar. Para que entre un archivo
puesto como acceso directo, comparte también el original con la cuenta de servicio. Un acceso directo a una
carpeta no se sigue: hay que mover o copiar la carpeta original.

**Archivos sueltos.** «Copiar archivos de Drive» usa el mismo selector y no necesita compartir nada:
`drive.file` cubre cada archivo elegido. El navegador los descarga y los sube como si vinieran del
computador, así que se copian una sola vez y no se sincronizan. Se puede usar aunque el proyecto ya
tenga carpeta (`src/features/expediente/hooks/traer-archivos-drive.ts`).

**Desde el chat de Hugo.** «Traer de Drive», en el + del compositor, usa el mismo selector y la misma descarga, pero la
copia queda en el chat y no en el expediente. Ver [Adjuntar desde el compositor](../producto/documentos-de-hugo.md#adjuntar-desde-el-compositor).

**Carpetas abiertas por enlace.** En diciembre de 2026 a una persona del equipo le funcionaba el
selector y a otra no, con la misma versión. La diferencia era la carpeta: la primera estaba en
«Cualquier persona con el enlace», así que la cuenta de servicio la leía con solo tener su id. La
segunda era privada y Google rechazó compartirla con `appNotAuthorizedToChild`. Una carpeta abierta por
enlace no aparece entre lo compartido con la cuenta de servicio, aunque sí la pueda leer.

Sirve como salida rápida, con dos cuidados:

- Que el acceso sea de **Lector**. Con **Editor**, cualquiera que tenga el enlace puede cambiar o borrar
  documentos, y el gestor trae los cambios en la siguiente sincronización.
- Que no tenga documentos reservados o con datos personales: el enlace se puede reenviar sin control.

Para cerrarla sin cortar la sincronización, primero compártela con la cuenta de servicio y con quienes
trabajan en ella, y después cambia el acceso general a «Restringido».

**«La clave de desarrollador de la API no es válida»** al abrir el selector: el origen no está en las
restricciones de sitios web de la clave (en local, `http://localhost:3000/*`).

## Selector de carpetas con Google Picker (opcional)

Para elegir la carpeta sin copiar y pegar su enlace, se puede activar la **Google Picker API** con
alcance `drive.file`. La sincronización programada sigue corriendo con la cuenta de servicio, así que
la carpeta debe estar compartida con ella.

**Comparte una sola vez una carpeta madre** (por ejemplo, "Expedientes Hugo") con la cuenta de
servicio como lector y crea dentro la carpeta de cada proyecto: heredan el acceso y basta elegirlas
en el selector.

Si la carpeta elegida no está compartida, el gestor intenta compartirla con un token temporal del
usuario (solo en cookie, sin refresh token). **Google lo rechaza si la carpeta ya tiene archivos**
(`appNotAuthorizedToChild`): `drive.file` cubre la carpeta elegida, no lo que hay dentro. En ese caso
el gestor explica el motivo, muestra el correo para compartirla a mano y ofrece **Dar acceso a Hugo**.

Ese botón pide el alcance completo `https://www.googleapis.com/auth/drive`, el único con el que Google
deja compartir una carpeta con contenido. El token se usa una vez en el servidor para compartir esa
carpeta como lector: no se guarda ni llega al navegador. El permiso sí queda dado en la cuenta de Google,
para no pedirlo cada vez, y la persona puede retirarlo en <https://myaccount.google.com/permissions>.
El gestor recuerda en una cookie el correo de la última cuenta conectada (180 días) y entra con ella.
"Cambiar cuenta" permite elegir otra. Es un alcance restringido: sin la verificación de Google, la pantalla advierte
que la app no está verificada, hay un tope de usuarios y una organización puede bloquearla. Quien
lo usa debe poder compartir la carpeta: a un lector, Google se lo niega.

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

## Probar la sincronización en local

Las pruebas automáticas usan respuestas simuladas de Drive. Si cambias la sincronización, pruébala también con
una carpeta real de archivos ficticios, la app y el servidor de Inngest (`http://localhost:8288`) corriendo.
La carpeta necesita más de 200 archivos con contenido distinto, para que la copia se haga en varias tandas, un
acceso directo a un archivo de otra carpeta compartida y otro a una carpeta.

| Qué hacer | Qué debe pasar |
| --- | --- |
| Subir a mano un archivo de la carpeta y después vincularla | El archivo queda una sola vez, con origen Drive |
| Esperar la primera copia | Entran todos. Entre tandas la tarjeta dice cuántos faltan (dura pocos segundos) |
| Mirar los accesos directos | El archivo entra y la carpeta sale entre los que requieren atención |
| Subir otra versión de un archivo en Drive y pulsar «Sincronizar ahora» | Solo ese documento pasa a la versión 2 |
| Desvincular conservando los documentos y volver a vincular | El total no cambia |
| En un proyecto en Estructuración, cambiar un archivo en Drive y evaluar sin sincronizar | En Inngest, `evaluar-completitud` pasa por `sincronizar-drive` y `esperar-drive` antes de `preparar-lotes`, y el documento ya tiene la versión nueva |

Detener la evaluación de prueba devuelve el proyecto a la etapa de su última evaluación vigente, que puede no ser
la que tenía. Al terminar, desvincula la carpeta quitando los documentos antes de borrarla de Drive.

## Rotar la clave

Crea una clave nueva en la misma cuenta, actualiza `GOOGLE_DRIVE_CREDENCIALES` y borra la anterior
en Google Cloud. El correo no cambia, así que las carpetas siguen compartidas.
