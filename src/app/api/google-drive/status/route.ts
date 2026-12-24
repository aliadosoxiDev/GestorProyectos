import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { leerTokenCookieDrive } from "@/features/expediente/server/google-drive-oauth";

export async function GET() {
  const usuario = await requireUser();
  const token = await leerTokenCookieDrive(usuario.id);
  // Sin conexión es un estado normal, no un error.
  if (!token) return NextResponse.json({ autenticado: false });
  return NextResponse.json({ autenticado: true, venceEn: token.venceEn });
}
