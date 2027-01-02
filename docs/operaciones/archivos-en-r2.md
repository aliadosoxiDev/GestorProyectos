# Archivos en Cloudflare R2

Los archivos (expedientes, biblioteca, documentos generados y miniaturas) se guardan en Supabase
Storage o en un bucket compatible con S3. Lo deciden las variables `S3_*`: si están, `src/lib/storage.ts`
usa el bucket S3 (`src/lib/almacen/s3.ts`), y si no, Supabase (`src/lib/almacen/supabase.ts`). El resto
del código no cambia. La base de datos y el login siguen en Supabase.

R2 no cobra la salida de datos e incluye 10 GB de almacenamiento al mes. El plan gratuito de Supabase
tiene 1 GB de archivos, y sus descargas gastan los mismos 5 GB de egress que la base.

## Estado al 1 de enero de 2027

- Producción usa R2: bucket `hugo-produccion`, con las variables `S3_*` en Vercel desde la noche del 1 de enero.
- Se copiaron los 1181 archivos (744 MB) y coinciden en ruta y tamaño. Se adelantó al 9 de enero porque
  el almacenamiento de Supabase iba en 0,97 de 1 GB.
- Los originales siguen en Supabase como respaldo y ocupan su cuota. Falta borrarlos, con confirmación del equipo.
- Falta medir el egress de la base desde el 9 de enero, cuando se reinicia la cuota. El ciclo anterior iba en
  6,53 de 5 GB y Supabase anunció restricciones desde el 28 de enero si se sigue por encima.
- Para pruebas locales existe el bucket `hugo-pruebas`.

## Crear el bucket

1. En Cloudflare, R2, crea un bucket **privado** (sin dominio público ni `r2.dev`).
2. En *Manage API tokens* crea un *Account API token* (no depende de un usuario) con permiso *Object Read & Write* solo para ese bucket.
3. En *Settings*, *CORS policy* del bucket, permite las subidas desde la app:

```json
[
  {
    "AllowedOrigins": ["https://<dominio de la app>"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

El navegador sube con una URL firmada. Sin esta regla las subidas fallan y las descargas siguen
funcionando. Para probar en local, usa otro bucket con el origen `http://localhost:3000`.

## Variables

| Variable | Valor |
|---|---|
| `S3_ENDPOINT` | `https://<id de la cuenta>.r2.cloudflarestorage.com` |
| `S3_BUCKET` | Nombre del bucket |
| `S3_ACCESS_KEY_ID` y `S3_SECRET_ACCESS_KEY` | Las del token |

Van todas o ninguna: con una sola, la app no arranca.

## Pasar los archivos de producción

La copia descarga todo lo que hay en Storage, y eso cuenta una vez como egress de Supabase. Conviene
hacerla al empezar un ciclo de facturación.

1. Despliega el código sin las variables `S3_*`. Todo sigue en Supabase.
2. Pon las variables en `.env.produccion` y mira qué falta, sin copiar:
   `CONFIRMAR_PRODUCCION=si pnpm archivos:copiar:prod`
3. Copia: `CONFIRMAR_PRODUCCION=si pnpm archivos:copiar:prod --copiar`
4. Pon las variables en Vercel y vuelve a desplegar, en un momento en que nadie esté subiendo archivos
   y sin corridas de Hugo en marcha.
5. Repite el paso 3 para traer lo que entró entre la primera copia y el despliegue. Salta lo ya copiado.
6. Abre un PDF, descarga un documento, sube un archivo y crea un proyecto con archivos.

El script nunca borra en Supabase. Deja los originales ahí unos días como respaldo.

## Volver a Supabase

Quita las variables `S3_*` y vuelve a desplegar. Lo que se haya subido a R2 después del cambio no está
en Supabase: hay que copiarlo a mano antes de volver.
