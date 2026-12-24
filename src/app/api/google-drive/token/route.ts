import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  configOAuthDrive,
  leerTokenCookieDrive,
  pickerDriveDisponible,
} from "@/features/expediente/server/google-drive-oauth";

export async function GET(request: Request) {
  const usuario = await requireUser();
  if (!pickerDriveDisponible()) {
    return NextResponse.json({ error: "El selector de Google Drive no está configurado." }, { status: 503 });
  }

  const token = await leerTokenCookieDrive(usuario.id);
  if (!token) {
    return NextResponse.json({ error: "No conectado a Google Drive." }, { status: 401 });
  }

  const { appId, pickerApiKey } = configOAuthDrive(new URL(request.url).origin);
  return NextResponse.json({ accessToken: token.accessToken, appId, pickerApiKey });
}
