import { after } from "next/server";
import type { EventoLectura } from "@/features/proyectos/lectura-expediente";
import { leerExpedienteSchema } from "@/features/proyectos/schemas";
import { leerExpediente } from "@/features/proyectos/server/leer-expediente";
import { requireUser } from "@/lib/auth";
import { prefijoBorrador } from "@/lib/storage";
import { flushTelemetria } from "@/lib/telemetria/langfuse";

// Excepción a "IA en Inngest": la persona espera frente al formulario a que se
// llene. Ver docs/decisiones/2026-12-lectura-expediente-en-route-handler.md.
export const maxDuration = 300;

/**
 * Hugo lee los archivos de un proyecto que aún no existe y devuelve, línea a
 * línea en NDJSON, el avance y cada campo del formulario que encuentra.
 */
export async function POST(req: Request) {
  const usuario = await requireUser();
  const cuerpo = leerExpedienteSchema.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) return new Response("Solicitud inválida.", { status: 400 });

  const { archivos, carpetaDriveId } = cuerpo.data;
  // Solo los borradores propios: la ruta de Storage lleva el id del usuario.
  if (!archivos.every((a) => a.storagePath.startsWith(prefijoBorrador(usuario.id)))) {
    return new Response("Archivo no encontrado.", { status: 404 });
  }

  const codificador = new TextEncoder();
  const cuerpoRespuesta = new ReadableStream<Uint8Array>({
    async start(controlador) {
      const emitir = (evento: EventoLectura) => {
        // Si la persona cerró la pantalla el stream ya no admite datos.
        if (req.signal.aborted) return;
        controlador.enqueue(codificador.encode(`${JSON.stringify(evento)}\n`));
      };
      try {
        await leerExpediente({ archivos, carpetaDriveId, usuarioId: usuario.id, emitir, signal: req.signal });
      } catch (err) {
        console.error("leer-expediente: falló la lectura:", err);
        emitir({ tipo: "error", mensaje: "Hugo no pudo leer el expediente. Intenta de nuevo o llena el formulario a mano." });
      } finally {
        if (!req.signal.aborted) controlador.close();
      }
    },
  });

  after(flushTelemetria);
  return new Response(cuerpoRespuesta, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
  });
}
