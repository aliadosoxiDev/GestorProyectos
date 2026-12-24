import { NextResponse } from "next/server";
import { z } from "zod";
import { obtenerDocumentoConTexto } from "@/features/expediente/data/obtener-documento-con-texto";
import { textoParaVisor } from "@/features/expediente/server/vista-documento";
import { requireUser } from "@/lib/auth";

/** Devuelve el texto extraído de un documento del expediente para verlo en el visor. */
export async function GET(req: Request, ctx: RouteContext<"/api/proyectos/[id]/documentos/[documentoId]/texto">) {
  await requireUser();
  const { id, documentoId } = await ctx.params;
  // `?version=` abre una versión anterior, p. ej. la que leyó una evaluación. Sin él, la actual.
  const version = new URL(req.url).searchParams.get("version") ?? undefined;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(documentoId).success || (version && !z.uuid().safeParse(version).success)) {
    return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });
  }

  const doc = await obtenerDocumentoConTexto(id, documentoId, version);
  if (!doc) return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });

  try {
    const resultado = await textoParaVisor(doc);
    return NextResponse.json(resultado);
  } catch (e) {
    console.error("proyectos: no se pudo obtener el texto del documento:", e);
    return NextResponse.json({ error: "No se pudo leer el texto del documento." }, { status: 500 });
  }
}
