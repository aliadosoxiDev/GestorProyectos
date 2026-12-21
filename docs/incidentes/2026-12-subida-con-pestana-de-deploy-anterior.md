# Al crear un proyecto, todos los archivos del expediente fallaron con "Server Action was not found" porque la pestaña era de un deploy anterior

**Fecha:** 2026-12-21
**Entorno:** producción (Vercel, Next.js 16)
**Impacto:** en "Nuevo proyecto", una persona agregó la carpeta de un expediente (decenas de PDF de
gestión ambiental) y ningún archivo subió. La ventana del expediente mostró un error por archivo con
el texto técnico de Next.js. No se perdieron datos: el borrador del asistente vive en `localStorage`
y vuelve al recargar.

## Síntoma

En la ventana "Expediente" de Hugo apareció una lista roja con una línea por archivo:

```
1 INSTRUCTIVO SEGUIMIENTO GESTION AMBIENTAL.pdf: Server Action "404e080f0e86eb1e9d7c98196bf5773cff64df895d" was not found on the server. Read more: https://nextjs.org/docs/messages/failed-to-find-server-action
```

En los logs de Vercel, `/proyectos/nuevo` registró una ráfaga del mismo error, una línea cada
~160 ms entre las 16:58 y las 16:59 (hora de Colombia):

```
Error: Failed to find Server Action "404e080f…". This request might be from an older or newer deployment.
```

## Diagnóstico

1. El último push a `main` antes del error fue `4399508` a las 16:03 (`git reflog show --date=iso
   origin/main`). La pestaña estaba abierta desde antes, con el JavaScript de un deploy anterior.
2. Next.js identifica cada Server Action con un ID que cambia en cada build. El servidor nuevo no
   reconoce el ID viejo y responde con el encabezado `x-nextjs-action-not-found`. El cliente lanza
   `UnrecognizedActionError` (`node_modules/next/dist/client/components/router-reducer/reducers/server-action-reducer.js`).
3. El prefijo `40` del ID indica una acción de un solo argumento. Cuadra con
   `prepararSubidaBorrador`, que `lector-expediente.tsx` llama una vez por archivo dentro de
   `enParalelo`. Cada llamada fallaba, el `catch` anotaba el error del archivo y seguía con el
   siguiente. Por eso hubo una línea de log y una línea en pantalla por cada archivo.

## Causa

Tres cosas juntas:

- Cada build calcula los IDs de las Server Actions con una sal distinta. La sal es la clave de
  cifrado de las acciones: si no se fija `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, `next build` genera
  una al azar (`generateEncryptionKeyBase64` en
  `node_modules/next/dist/server/app-render/encryption-utils-server.js`) y la guarda en la caché
  del build hasta 14 días. Cuando la clave cambia, todas las acciones cambian de ID aunque su código
  no haya cambiado.
- El plan Hobby de Vercel no incluye Skew Protection, que enviaría la pestaña vieja a su propio
  deploy.
- Las subidas por lotes (`lector-expediente.tsx` en el asistente y `subir-documentos.tsx` en el
  expediente del proyecto) trataban ese error como un fallo del archivo. Seguían con el resto de la
  tanda, aunque todas las llamadas iban a fallar igual, y mostraban el mensaje en inglés de Next.js.

## Solución

- `src/lib/version-obsoleta.ts` reconoce el error con `unstable_isUnrecognizedActionError` de
  `next/navigation` y define un aviso en español: "Se publicó una versión nueva de la aplicación.
  Recarga la página y vuelve a subir los archivos."
- Las dos subidas por lotes cortan la tanda al primer error de ese tipo y muestran solo ese aviso en
  vez de un error por archivo.
- Pendiente en Vercel: fijar `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` en Production y Preview con una
  clave de 32 bytes en base64 (`openssl rand -base64 32`) y no cambiarla. Con la sal fija, una
  acción conserva su ID entre deploys mientras no cambien su archivo ni su nombre, y la pestaña vieja
  sigue funcionando. Una acción renombrada, movida o borrada sigue fallando, y para eso queda el
  aviso de arriba. Cambiar la clave invalida de una vez los IDs de todas las pestañas abiertas.
- Con plan Pro, Skew Protection (Project Settings, Advanced) cubre también los casos que la clave
  fija no cubre.

## Cómo detectarlo otra vez

- En los logs de Vercel, `Failed to find Server Action "…". This request might be from an older or
  newer deployment.` repetido. Comparar la hora con el último push a `main`.
- Afecta a cualquier Server Action que se llame desde una pestaña abierta antes de un deploy. Las
  llamadas repetidas (subidas por lotes, sondeos, el `token` de `useRealtime`) lo multiplican en los
  logs. Para una llamada nueva que se repita, usar `esVersionObsoleta` y dejar de insistir.
