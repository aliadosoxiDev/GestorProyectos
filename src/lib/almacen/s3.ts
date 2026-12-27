import "server-only";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { enTandas } from "@/lib/en-paralelo";
import type { Almacen, ArchivoListado } from "./tipos";

export type ConfiguracionS3 = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };

/** Lo que admite `DeleteObjects` por llamada. */
const MAX_BORRADO = 1000;
/** Lo que tiene el navegador para empezar la subida, como la URL firmada de Supabase. */
const VIGENCIA_SUBIDA = 7200;

/** `attachment` con el nombre en UTF-8 y un respaldo en ASCII. */
export function disposicionDescarga(nombre: string) {
  const ascii = nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]|["\\]/g, "_");
  const utf8 = encodeURIComponent(nombre).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

/** Un bucket compatible con S3, pensado para Cloudflare R2: no cobra la salida de datos. */
export function almacenS3({ endpoint, region, bucket: Bucket, accessKeyId, secretAccessKey }: ConfiguracionS3): Almacen {
  const cliente = new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    // Por defecto el SDK firma la suma del cuerpo, y al firmar una subida del navegador el cuerpo aún no existe.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  return {
    async firmarSubida(ruta, mimeType) {
      const url = await getSignedUrl(cliente, new PutObjectCommand({ Bucket, Key: ruta, ContentType: mimeType }), { expiresIn: VIGENCIA_SUBIDA });
      return { url, cabeceras: { "Content-Type": mimeType } };
    },
    async firmarLectura(ruta, segundos, nombre) {
      // S3 firma la URL de cualquier ruta, exista o no. Quien la pide espera un error si el archivo no está.
      await cliente.send(new HeadObjectCommand({ Bucket, Key: ruta }));
      const comando = new GetObjectCommand({
        Bucket,
        Key: ruta,
        ...(nombre === undefined ? { ResponseCacheControl: `private, max-age=${segundos}` } : { ResponseContentDisposition: disposicionDescarga(nombre) }),
      });
      return getSignedUrl(cliente, comando, { expiresIn: segundos });
    },
    async descargar(ruta) {
      const { Body } = await cliente.send(new GetObjectCommand({ Bucket, Key: ruta }));
      if (!Body) throw new Error("La respuesta llegó sin contenido");
      return Body.transformToByteArray();
    },
    async subir(ruta, contenido, mimeType) {
      await cliente.send(new PutObjectCommand({ Bucket, Key: ruta, Body: contenido, ContentType: mimeType }));
    },
    async mover(origen, destino) {
      const CopySource = [Bucket, ...origen.split("/")].map(encodeURIComponent).join("/");
      await cliente.send(new CopyObjectCommand({ Bucket, Key: destino, CopySource }));
      await cliente.send(new DeleteObjectCommand({ Bucket, Key: origen }));
    },
    async listar(carpeta) {
      const archivos: ArchivoListado[] = [];
      const subcarpetas: string[] = [];
      let ContinuationToken: string | undefined;
      do {
        const pagina = await cliente.send(
          new ListObjectsV2Command({ Bucket, Prefix: carpeta ? `${carpeta}/` : undefined, Delimiter: "/", ContinuationToken }),
        );
        for (const a of pagina.Contents ?? []) {
          if (!a.Key || !a.LastModified) throw new Error("El listado llegó sin la ruta o la fecha de un archivo");
          archivos.push({ ruta: a.Key, creadoEn: a.LastModified.getTime(), bytes: a.Size ?? 0 });
        }
        for (const p of pagina.CommonPrefixes ?? []) if (p.Prefix) subcarpetas.push(p.Prefix.replace(/\/$/, ""));
        ContinuationToken = pagina.IsTruncated ? pagina.NextContinuationToken : undefined;
      } while (ContinuationToken);
      return { archivos, subcarpetas };
    },
    async eliminar(rutas) {
      for (const tanda of enTandas(rutas, MAX_BORRADO)) {
        const { Errors } = await cliente.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: tanda.map((Key) => ({ Key })), Quiet: true } }));
        if (Errors?.length) throw new Error(`${Errors[0].Key}: ${Errors[0].Message ?? Errors[0].Code}`);
      }
    },
  };
}
