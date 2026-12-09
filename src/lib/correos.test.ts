import { describe, expect, it } from "vitest";
import { correoPermitido, resolverAcceso } from "./correos";

const config = { correos: ["ana@gmail.com"], dominios: ["aliadosoxi.com"], produccion: true };

describe("correoPermitido", () => {
  it("acepta correos y dominios de la lista sin importar mayúsculas", () => {
    expect(correoPermitido("Ana@Gmail.com", config)).toBe(true);
    expect(correoPermitido("pedro@ALIADOSOXI.com", config)).toBe(true);
  });

  it("rechaza lo que no está en la lista", () => {
    expect(correoPermitido("otro@gmail.com", config)).toBe(false);
    expect(correoPermitido("x@aliadosoxi.com.co", config)).toBe(false);
  });

  it("rechaza correos vacíos", () => {
    expect(correoPermitido(null, config)).toBe(false);
    expect(correoPermitido("", config)).toBe(false);
  });

  it("sin lista solo permite fuera de producción", () => {
    const vacia = { correos: [], dominios: [] };
    expect(correoPermitido("a@b.com", { ...vacia, produccion: false })).toBe(true);
    expect(correoPermitido("a@b.com", { ...vacia, produccion: true })).toBe(false);
  });
});

describe("resolverAcceso", () => {
  const entorno = { admins: ["ana@gmail.com"], produccion: true };

  it("cualquier cuenta autenticada con correo entra, aunque no esté en la tabla ni en el entorno", () => {
    expect(resolverAcceso("otro@gmail.com", null, entorno)).toEqual({ autorizado: true, admin: false });
    expect(resolverAcceso("luis@gmail.com", "miembro", entorno)).toEqual({ autorizado: true, admin: false });
  });

  it("la tabla o ADMIN_EMAILS dan rol admin", () => {
    expect(resolverAcceso("luis@gmail.com", "admin", entorno)).toEqual({ autorizado: true, admin: true });
    expect(resolverAcceso("ana@gmail.com", null, entorno)).toEqual({ autorizado: true, admin: true });
  });

  it("ser miembro en la tabla no quita el admin que da el entorno", () => {
    expect(resolverAcceso("ana@gmail.com", "miembro", entorno)).toEqual({ autorizado: true, admin: true });
  });

  it("sin correo no hay acceso", () => {
    expect(resolverAcceso(null, "admin", entorno)).toEqual({ autorizado: false, admin: false });
  });

  it("sin ADMIN_EMAILS solo da admin fuera de producción", () => {
    const vacio = { admins: [] };
    expect(resolverAcceso("a@b.com", null, { ...vacio, produccion: false })).toEqual({ autorizado: true, admin: true });
    expect(resolverAcceso("a@b.com", null, { ...vacio, produccion: true })).toEqual({ autorizado: true, admin: false });
  });
});
