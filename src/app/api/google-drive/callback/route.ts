import { cookies } from "next/headers";
import { env } from "@/env";
import { requireUser } from "@/lib/auth";
import {
  canjearCodigoDrive,
  COOKIE_ESTADO_DRIVE,
  COOKIE_TOKEN_DRIVE,
  respuestaPopupDrive,
} from "@/features/expediente/server/google-drive-oauth";

export async function GET(request: Request) {
  const usuario = await requireUser();
  const { searchParams, origin } = new URL(request.url);
  const codigo = searchParams.get("code");
  const estado = searchParams.get("state");

  const almacen = await cookies();
  const estadoGuardado = almacen.get(COOKIE_ESTADO_DRIVE)?.value;
  almacen.delete(COOKIE_ESTADO_DRIVE);

  if (!codigo || !estado || !estadoGuardado || estado !== estadoGuardado) {
    return respuestaPopupDrive(false, 400);
  }

  try {
    const { accessToken, expiresIn } = await canjearCodigoDrive(codigo, origin);
    const venceEn = Date.now() + expiresIn * 1000;
    almacen.set(COOKIE_TOKEN_DRIVE, JSON.stringify({ accessToken, venceEn, usuarioId: usuario.id }), {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: Math.max(60, expiresIn - 60),
      path: "/",
    });
    return respuestaPopupDrive(true);
  } catch (err) {
    console.error("google-drive/callback: no se pudo canjear el código:", err);
    return respuestaPopupDrive(false, 500);
  }
}
