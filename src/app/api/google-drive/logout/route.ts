import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { COOKIE_TOKEN_DRIVE } from "@/features/proyectos/server/google-drive-oauth";

export async function POST() {
  await requireUser();
  const almacen = await cookies();
  almacen.delete(COOKIE_TOKEN_DRIVE);
  return NextResponse.json({ ok: true });
}
