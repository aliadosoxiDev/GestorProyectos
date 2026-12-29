# Cuando Hugo no responde: saldo de DeepInfra y worker local

Dos fallos del 2026-12-28 que parecen del código y no lo son.

## «You need positive balance to do inference»

La cuenta de DeepInfra no tiene saldo. No es la clave: una nueva de la misma cuenta falla igual.

1. Recargar la cuenta, o usar la clave de una que tenga saldo.
2. En local, cambiar `DEEPINFRA_API_KEY` en `.env.local`. Producción tiene la suya en las variables de
   Vercel y solo la toma con un despliegue nuevo.
3. Probar con una pregunta de `pnpm eval:chat` y `IA_PROVEEDOR=deepinfra` (ver
   [cómo se corre](eval-chat.md#cómo-se-corre)). Con 0 pasos y 1 segundo, la llamada no llegó al modelo.

### Qué ve el equipo y a quién se le avisa

El chat dice que Hugo está sin servicio y que repetir el mensaje no ayuda (`src/lib/ai/sin-saldo.ts`).
Cuando un flujo de Inngest o el chat de inicio falla por saldo, sale un correo a `ADMIN_EMAILS`, uno cada
seis horas como máximo (`src/inngest/functions/avisar-sin-saldo.ts`). No avisa antes de que se acabe el
saldo: para eso está la recarga automática del proveedor.

Para activarlo en producción:

1. En Vercel, agregar `RESEND_API_KEY` y `CORREO_ALERTAS_REMITENTE`, con un remitente de un dominio
   verificado en Resend, por ejemplo `Hugo <avisos@dominio.com>`.
2. Desplegar y comprobar que Inngest sincronizó `vigilar-sin-saldo` y `avisar-sin-saldo`.
3. En Inngest, enviar el evento `ia/sin-saldo` con `{"origen": "prueba"}` y revisar que llegue el correo.

Sin esas variables no se envía nada, queda un error en el registro y el chat le pide al equipo avisar.

## `EHOSTUNREACH` hacia el worker local

`pnpm dev` no llega a `IA_LOCAL_URL` y `curl` desde la misma terminal sí. Apunta al permiso de Red local de
macOS, que se le exige a Node a nombre de la app que abrió la terminal y no a las herramientas del sistema.
Pasó con las terminales de Orca.

1. Ajustes del Sistema, Privacidad y seguridad, Red local: activar la app. Si ya está activa, apagarla y
   prenderla.
2. Detener `pnpm dev` y volver a correrlo.
3. Si sigue igual, reiniciar el Mac. Orca deja vivo el proceso de sus terminales aunque se cierre la ventana.

Para comprobarlo, desde esa terminal y con la dirección de `IA_LOCAL_URL`, debe imprimir `200`:

```bash
node -e 'fetch("http://<worker>:8000/v1/models").then(r=>console.log(r.status),e=>console.log(e.cause?.code))'
```
