import { cookies } from "next/headers";
import { env } from "@/env";
import { requireUser } from "@/lib/auth";
import {
  canjearCodigoDrive,
  carpetaDeEstado,
  compartirConPermisoCompleto,
  COOKIE_CUENTA_DRIVE,
  COOKIE_ESTADO_DRIVE,
  COOKIE_TOKEN_DRIVE,
  correoDeCuentaDrive,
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

  const carpetaId = carpetaDeEstado(estado);
  try {
    const { accessToken, expiresIn, alcances } = await canjearCodigoDrive(codigo, origin);
    const correo = await correoDeCuentaDrive(accessToken);
    if (correo) {
      almacen.set(COOKIE_CUENTA_DRIVE, JSON.stringify({ correo, usuarioId: usuario.id }), {
        httpOnly: true,
        secure: env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 180 * 24 * 60 * 60,
        path: "/",
      });
    }
    if (carpetaId) {
      const fallo = await compartirConPermisoCompleto(accessToken, alcances, carpetaId);
      return fallo ? respuestaPopupDrive(false, 200, fallo.error) : respuestaPopupDrive(true);
    }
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
