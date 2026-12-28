import "server-only";
import { xlsxHugo } from "@/features/conversaciones/server/xlsx-hugo";
import { nombreCertificado, tipoCertificado } from "../domain/catalogo";
import type { LibroCotizacion } from "../domain/libro-cotizacion";

/** El Excel del proveedor como descarga, con el nombre de su solicitud. */
export async function respuestaExcelCotizacion(libro: LibroCotizacion, ambito: string) {
  const nombre = `${nombreCertificado(tipoCertificado("cotizacion")!, ambito)}.xlsx`;
  return new Response(new Uint8Array(await xlsxHugo(libro)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="cotizacion.xlsx"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      "Cache-Control": "no-store",
    },
  });
}
