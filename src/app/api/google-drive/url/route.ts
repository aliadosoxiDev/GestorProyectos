import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { env } from "@/env";
import { requireUser } from "@/lib/auth";
import {
  COOKIE_ESTADO_DRIVE,
  pickerDriveDisponible,
  urlAutorizacionDrive,
} from "@/features/expediente/server/google-drive-oauth";

export async function GET(request: Request) {
  await requireUser();
  if (!pickerDriveDisponible()) {
    return NextResponse.json({ error: "El selector de Google Drive no está configurado." }, { status: 503 });
  }

  const estado = randomUUID();
  const almacen = await cookies();
  almacen.set(COOKIE_ESTADO_DRIVE, estado, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });

  const url = urlAutorizacionDrive(new URL(request.url).origin, estado);
  return NextResponse.json({ url });
}
