# En producción ninguna función de Inngest corre: la app nunca se sincronizó

**Fecha:** 2026-12-10
**Entorno:** producción (Vercel e Inngest Cloud)
**Impacto:** desde el primer despliegue no corría ninguna función de Inngest en producción. La
ideación se quedaba en "En cola", y los documentos subidos al expediente no tenían texto extraído.
Tampoco corrían la evaluación, los formatos, la formulación ni la biblioteca.

## Síntoma

En el panel de Hugo, la ideación muestra "En proceso" y el paso "En cola", pero nunca pasa a
"Hugo investiga el territorio en internet". No hay error visible: `inngest.send` no falla, así que
la Server Action no marca la ideación como fallida.

## Diagnóstico

1. Con la `INNGEST_SIGNING_KEY` de `.env.produccion` se consulta la API REST de Inngest Cloud. El
   evento sí llegó:

   ```bash
   K=$(grep -E "^INNGEST_SIGNING_KEY=" .env.produccion | cut -d= -f2- | tr -d '" \r')
   curl -s -H "Authorization: Bearer $K" \
     "https://api.inngest.com/v1/events?name=ideacion/solicitada&limit=3"
   ```

   No sirve `source .env.produccion`: el archivo no se puede cargar como script de shell.

2. Las corridas de ese evento vienen vacías. Lo mismo pasaba con todas las ideaciones anteriores
   y con los eventos `documento/registrado`:

   ```bash
   curl -s -H "Authorization: Bearer $K" "https://api.inngest.com/v1/events/<internal_id>/runs"
   # {"data":[]}
   ```

   Un evento sin corridas quiere decir que no hay ninguna función registrada que lo escuche.

3. En Inngest Cloud (entorno Production, Apps) no había ninguna app activa, solo "Unattached
   syncs". Eran decenas de intentos fallidos desde el 2026-12-09 con el error `We could not reach
   your URL`, contra la URL de la rama:
   `https://gestor-proyectos-git-main-aliadosoxidev-7153.vercel.app/api/inngest`.

4. Esa URL responde con `302` hacia el login de Vercel:

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" \
     https://gestor-proyectos-git-main-aliadosoxidev-7153.vercel.app/api/inngest
   # 302 https://vercel.com/sso-api?url=...
   ```

## Causa

La integración de Vercel con Inngest estaba activa y había cargado `INNGEST_EVENT_KEY` e
`INNGEST_SIGNING_KEY` en Vercel. Por eso el envío de eventos funcionaba. Pero la integración
sincroniza contra las URL `*.vercel.app` del despliegue, y Vercel Authentication (Deployment
Protection) las protege. Inngest nunca pudo leer `/api/inngest`, así que nunca registró las
funciones.

No lo causa el código. `src/proxy.ts` ya excluye `api/inngest` de la sesión, pero la protección
de Vercel actúa antes de que la petición llegue a la app.

## Solución

1. En Vercel, en el proyecto `gestor-proyectos`, ir a Settings, luego Deployment Protection, y en
   **Protection Bypass for Automation** generar un secreto.
2. En Inngest, ir a Integrations, luego Vercel, y en Configure de `gestor-proyectos` pegar ese
   secreto como llave de Deployment Protection.
3. Hacer un redeploy de producción en Vercel. La app `gestor-proyectos` aparece activa en Apps, y
   los eventos nuevos generan corridas. Se comprobó con `ideacion/solicitada`, cuya corrida quedó
   en `Running`.

## Después de arreglarlo

- Inngest no reprocesa los eventos que llegaron cuando no había funciones. Una ideación que quedó
  en "En cola" se detiene con "Detener ideación" y se vuelve a lanzar.
- Los documentos subidos antes del arreglo siguen sin texto extraído. Hay que reenviar sus eventos
  `documento/registrado` desde el panel de Inngest (Replay) o volver a subirlos.

## Cómo detectarlo otra vez

- Un evento con `runs` vacío en la API, o Apps sin ninguna app activa en Inngest Cloud.
- Si se agrega otro entorno de Vercel (por ejemplo, previews con su propio entorno de Inngest),
  ese entorno necesita también el secreto de bypass.
