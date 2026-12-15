import { archivoHugo, nombreVisible, rutaArchivo } from "@/features/conversaciones/documentos";
import { requireUser } from "@/lib/auth";
import { crearUrlDeDescarga } from "@/lib/storage";

export async function GET(_request: Request, contexto: RouteContext<"/api/documentos-hugo/[carpeta]/[archivo]">) {
  const usuario = await requireUser();
  const datos = archivoHugo.safeParse(await contexto.params);
  if (!datos.success) return new Response("Archivo inválido", { status: 400 });

  try {
    const url = await crearUrlDeDescarga(rutaArchivo(datos.data, usuario.id), nombreVisible(datos.data.archivo));
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
  } catch {
    return new Response("Documento no disponible", { status: 404 });
  }
}
