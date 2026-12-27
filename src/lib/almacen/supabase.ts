import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Almacen, ArchivoListado } from "./tipos";

const POR_PAGINA = 1000;

/** El bucket privado de Supabase Storage, con la llave secreta. */
export function almacenSupabase(nombreBucket: string): Almacen {
  const bucket = () => createAdminClient().storage.from(nombreBucket);
  return {
    async firmarSubida(ruta, mimeType) {
      const { data, error } = await bucket().createSignedUploadUrl(ruta);
      if (error) throw error;
      return { url: data.signedUrl, cabeceras: { "Content-Type": mimeType } };
    },
    async firmarLectura(ruta, segundos, nombre) {
      const { data, error } = await bucket().createSignedUrl(ruta, segundos, nombre === undefined ? undefined : { download: nombre });
      if (error) throw error;
      return data.signedUrl;
    },
    async descargar(ruta) {
      const { data, error } = await bucket().download(ruta);
      if (error) throw error;
      return new Uint8Array(await data.arrayBuffer());
    },
    async subir(ruta, contenido, mimeType) {
      const { error } = await bucket().upload(ruta, contenido, { contentType: mimeType, upsert: true });
      if (error) throw error;
    },
    async mover(origen, destino) {
      const { error } = await bucket().move(origen, destino);
      if (error) throw error;
    },
    async listar(carpeta) {
      const archivos: ArchivoListado[] = [];
      const subcarpetas: string[] = [];
      for (let offset = 0; ; offset += POR_PAGINA) {
        const { data, error } = await bucket().list(carpeta, { limit: POR_PAGINA, offset });
        if (error) throw error;
        for (const a of data) {
          const ruta = carpeta ? `${carpeta}/${a.name}` : a.name;
          // Las subcarpetas llegan sin id.
          if (!a.id) subcarpetas.push(ruta);
          else if (a.created_at) archivos.push({ ruta, creadoEn: Date.parse(a.created_at), bytes: Number(a.metadata?.size ?? 0) });
          else throw new Error(`Storage no dio la fecha de ${ruta}`);
        }
        if (data.length < POR_PAGINA) return { archivos, subcarpetas };
      }
    },
    async eliminar(rutas) {
      const { error } = await bucket().remove(rutas);
      if (error) throw error;
    },
  };
}
