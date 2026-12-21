import { archivoHugo, nombreVisible, rutaArchivo } from "@/features/conversaciones/documentos";
import { avisoVista, vistaArchivoStorage } from "@/features/referencia/server/vista-original";
import { requireUser } from "@/lib/auth";
import { crearUrlDeDescarga } from "@/lib/storage";

export async function GET(request: Request, contexto: RouteContext<"/api/documentos-hugo/[carpeta]/[archivo]">) {
  const usuario = await requireUser();
  const vista = new URL(request.url).searchParams.get("vista") === "1";
  const datos = archivoHugo.safeParse(await contexto.params);
  if (!datos.success) {
    return vista ? avisoVista("Archivo inválido.", 400) : new Response("Archivo inválido", { status: 400 });
  }

  const storagePath = rutaArchivo(datos.data, usuario.id);
  const nombre = nombreVisible(datos.data.archivo);

  if (vista) {
    try {
      const resultado = await vistaArchivoStorage({ storagePath, titulo: nombre, nombre });
      if ("redirigir" in resultado) {
        return new Response(null, { status: 302, headers: { Location: resultado.redirigir, "Cache-Control": "private, no-store" } });
      }
      return resultado.respuesta;
    } catch {
      return avisoVista("Documento no disponible.", 404);
    }
  }

  try {
    const url = await crearUrlDeDescarga(storagePath, nombre);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
  } catch {
    return new Response("Documento no disponible", { status: 404 });
  }
}
