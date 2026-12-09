import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { accesos } from "@/db/schema";
import { obtenerRolDeCorreo } from "./obtener-rol-de-correo";

describe("tabla accesos contra Postgres", () => {
  it("devuelve el rol sin importar mayúsculas ni espacios del correo de la sesión", async () => {
    await db.insert(accesos).values([
      { correo: "ana@aliadosoxi.com", rol: "admin" },
      { correo: "luis@gmail.com" },
    ]);

    expect(await obtenerRolDeCorreo(" Ana@AliadosOxi.com ")).toBe("admin");
    expect(await obtenerRolDeCorreo("luis@gmail.com")).toBe("miembro");
    expect(await obtenerRolDeCorreo("otro@gmail.com")).toBeNull();
  });

  it("rechaza correos con mayúsculas, espacios o sin arroba", async () => {
    for (const correo of ["Ana@gmail.com", " ana@gmail.com", "ana"]) {
      await expect(db.insert(accesos).values({ correo })).rejects.toThrow();
    }
  });
});
