import { NextResponse } from "next/server";
import { z } from "zod";
import { listarVersionesDocumento } from "@/features/expediente/data/listar-versiones-documento";
import type { VersionVisor } from "@/features/expediente/types";
import { requireUser } from "@/lib/auth";

/** Historial de versiones de un documento del expediente para el visor, la más reciente primero. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/documentos/[documentoId]/versiones">) {
  await requireUser();
  const { id, documentoId } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(documentoId).success) {
    return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });
  }

  const versiones = await listarVersionesDocumento(id, documentoId);
  if (versiones.length === 0) return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });
  return NextResponse.json(versiones.map((v): VersionVisor => ({ ...v, createdAt: v.createdAt.toISOString() })));
}
