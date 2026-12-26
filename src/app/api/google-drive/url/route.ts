import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { env } from "@/env";
import { requireUser } from "@/lib/auth";
import { idCarpetaDeEnlace } from "@/features/expediente/domain/drive";
import {
  COOKIE_ESTADO_DRIVE,
  crearEstadoDrive,
  leerCuentaDrive,
  pickerDriveDisponible,
  urlAutorizacionDrive,
} from "@/features/expediente/server/google-drive-oauth";

export async function GET(request: Request) {
  const usuario = await requireUser();
  if (!pickerDriveDisponible()) {
    return NextResponse.json({ error: "El selector de Google Drive no está configurado." }, { status: 503 });
  }

  // Con `compartir` se pide el permiso de un solo uso para dar acceso a esa carpeta.
  const { searchParams, origin } = new URL(request.url);
  const compartir = searchParams.get("compartir");
  const carpetaId = compartir === null ? null : idCarpetaDeEnlace(compartir);
  if (compartir !== null && !carpetaId) return NextResponse.json({ error: "La carpeta no es válida." }, { status: 400 });

  const estado = crearEstadoDrive(randomUUID(), carpetaId);
  const almacen = await cookies();
  almacen.set(COOKIE_ESTADO_DRIVE, estado, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });

  const cuenta = searchParams.has("cambiarCuenta") ? null : await leerCuentaDrive(usuario.id);
  const url = urlAutorizacionDrive(origin, estado, cuenta);
  return NextResponse.json({ url });
}
