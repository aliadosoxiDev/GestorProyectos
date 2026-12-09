import { describe, expect, it } from "vitest";
import { MENSAJE_ENLACE_VENCIDO, leerFragmentoAuth } from "./fragmento";

describe("leerFragmentoAuth", () => {
  it("ignora hashes vacíos o sin parámetros de auth", () => {
    expect(leerFragmentoAuth("")).toEqual({ tipo: "ninguno" });
    expect(leerFragmentoAuth("#")).toEqual({ tipo: "ninguno" });
    expect(leerFragmentoAuth("#seccion")).toEqual({ tipo: "ninguno" });
  });

  it("interpreta errores de enlace expirado y errores genéricos", () => {
    expect(leerFragmentoAuth("#error=access_denied&error_code=otp_expired&sb=")).toEqual({
      tipo: "error",
      mensaje: MENSAJE_ENLACE_VENCIDO,
    });
    expect(leerFragmentoAuth("#error=server_error")).toEqual({
      tipo: "error",
      mensaje: "No se pudo validar el enlace del correo. Intenta de nuevo.",
    });
  });

  it("redirige invitaciones a aceptar-invitacion y recuperaciones a nueva-contrasena", () => {
    expect(leerFragmentoAuth("#access_token=abc&refresh_token=def&type=invite")).toEqual({
      tipo: "sesion",
      accessToken: "abc",
      refreshToken: "def",
      destino: "/login/aceptar-invitacion",
    });
    expect(leerFragmentoAuth("#access_token=abc&refresh_token=def&type=recovery")).toEqual({
      tipo: "sesion",
      accessToken: "abc",
      refreshToken: "def",
      destino: "/login/nueva-contrasena",
    });
    expect(leerFragmentoAuth("#access_token=abc&refresh_token=def&type=magiclink")).toEqual({
      tipo: "sesion",
      accessToken: "abc",
      refreshToken: "def",
      destino: "/",
    });
  });
});
