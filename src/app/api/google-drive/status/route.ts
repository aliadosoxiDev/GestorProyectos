import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { leerTokenCookieDrive } from "@/features/proyectos/server/google-drive-oauth";

export async function GET() {
  await requireUser();
  const token = await leerTokenCookieDrive();
  if (!token) return NextResponse.json({ autenticado: false }, { status: 401 });
  return NextResponse.json({ autenticado: true });
}
