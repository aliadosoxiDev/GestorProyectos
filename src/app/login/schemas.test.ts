import { describe, expect, it } from "vitest";
import { entrarSchema, nuevaContrasenaSchema, registroSchema } from "./schemas";

describe("esquemas de acceso", () => {
  it("normaliza el correo", () => {
    const r = entrarSchema.parse({ correo: "  Ana@AliadosOxi.com ", contrasena: "x" });
    expect(r.correo).toBe("ana@aliadosoxi.com");
  });

  it("exige contraseñas de al menos 8 caracteres y que coincidan", () => {
    const base = { nombre: "Ana", correo: "ana@aliadosoxi.com" };
    expect(registroSchema.safeParse({ ...base, contrasena: "corta", confirmacion: "corta" }).success).toBe(false);
    const distinta = registroSchema.safeParse({ ...base, contrasena: "suficiente1", confirmacion: "otra-cosa1" });
    expect(distinta.error?.issues[0]?.path).toEqual(["confirmacion"]);
    expect(nuevaContrasenaSchema.safeParse({ contrasena: "suficiente1", confirmacion: "suficiente1" }).success).toBe(true);
  });
});
