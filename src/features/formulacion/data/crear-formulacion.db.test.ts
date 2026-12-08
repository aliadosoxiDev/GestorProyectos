import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { crearFormulacion } from "./crear-formulacion";

describe("crearFormulacion contra Postgres", () => {
  it("no deja dos formulaciones en proceso del mismo proyecto, aunque lleguen a la vez", async () => {
    const usuario = await crearUsuario();
    const proyecto = await crearProyecto({ estado: "en_formulacion" });
    const valores = { proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null };

    const creadas = await Promise.all([crearFormulacion(valores), crearFormulacion(valores)]);

    expect(creadas.filter(Boolean)).toHaveLength(1);
  });

  it("deja lanzar otra cuando la anterior terminó", async () => {
    const usuario = await crearUsuario();
    const proyecto = await crearProyecto({ estado: "en_formulacion" });
    const valores = { proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null };
    const primera = await crearFormulacion(valores);
    await db.update(formulaciones).set({ estado: "fallida" }).where(eq(formulaciones.id, primera!.id));

    expect(await crearFormulacion(valores)).not.toBeNull();
  });

  it("no frena a otro proyecto", async () => {
    const usuario = await crearUsuario();
    const [a, b] = await Promise.all([crearProyecto({ estado: "en_formulacion" }), crearProyecto({ estado: "en_formulacion" })]);
    await crearFormulacion({ proyectoId: a.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null });

    expect(await crearFormulacion({ proyectoId: b.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null })).not.toBeNull();
  });
});
