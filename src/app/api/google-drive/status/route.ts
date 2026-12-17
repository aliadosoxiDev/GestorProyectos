import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { leerTokenCookieDrive } from "@/features/proyectos/server/google-drive-oauth";

export async function GET() {
  const usuario = await requireUser();
  const token = await leerTokenCookieDrive(usuario.id);
  if (!token) return NextResponse.json({ autenticado: false }, { status: 401 });
  return NextResponse.json({ autenticado: true, venceEn: token.venceEn });
}
