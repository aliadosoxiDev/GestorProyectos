import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  configOAuthDrive,
  leerTokenCookieDrive,
  pickerDriveDisponible,
} from "@/features/proyectos/server/google-drive-oauth";

export async function GET(request: Request) {
  await requireUser();
  if (!pickerDriveDisponible()) {
    return NextResponse.json({ error: "El selector de Google Drive no está configurado." }, { status: 503 });
  }

  const accessToken = await leerTokenCookieDrive();
  if (!accessToken) {
    return NextResponse.json({ error: "No conectado a Google Drive." }, { status: 401 });
  }

  const { appId, pickerApiKey } = configOAuthDrive(new URL(request.url).origin);
  return NextResponse.json({ accessToken, appId, pickerApiKey });
}
