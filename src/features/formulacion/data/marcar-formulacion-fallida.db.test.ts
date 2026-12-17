import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { limiteVencimiento } from "../domain/estados";
import { avanzarFormulacion } from "./avanzar-formulacion";
import { crearFormulacion } from "./crear-formulacion";
import { marcarFormulacionFallida } from "./marcar-formulacion-fallida";

async function enProceso() {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "en_formulacion" });
  const valores = { proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null };
  const formulacion = await crearFormulacion(valores);
  return { id: formulacion!.id, valores };
}

/** `updated_at` se pone solo al actualizar: se cambia con SQL para no pasar por `$onUpdate`. */
const sinAvanzarDesdeHace = (id: string, horas: number) =>
  db.execute(sql`update formulaciones set updated_at = now() - make_interval(hours => ${horas}) where id = ${id}`);

const fila = async (id: string) =>
  (await db.select({ estado: formulaciones.estado, error: formulaciones.error }).from(formulaciones).where(eq(formulaciones.id, id)))[0];

describe("formulaciones vencidas contra Postgres", () => {
  it("no da por vencida una formulación que avanzó hace poco", async () => {
    const { id } = await enProceso();

    expect(await marcarFormulacionFallida({ formulacionId: id, error: "Vencida", sinAvanzarDesde: limiteVencimiento() })).toBe(false);
    expect((await fila(id)).estado).toBe("pendiente");
  });

  it("da por vencida la que no avanza hace rato y deja lanzar otra", async () => {
    const { id, valores } = await enProceso();
    await sinAvanzarDesdeHace(id, 2);

    expect(await marcarFormulacionFallida({ formulacionId: id, error: "Vencida", sinAvanzarDesde: limiteVencimiento() })).toBe(true);
    expect(await crearFormulacion(valores)).not.toBeNull();
  });

  it("una corrida vieja no revive la formulación vencida ni le cambia el error", async () => {
    const { id } = await enProceso();
    await sinAvanzarDesdeHace(id, 2);
    await marcarFormulacionFallida({ formulacionId: id, error: "Vencida", sinAvanzarDesde: limiteVencimiento() });

    expect(await avanzarFormulacion({ formulacionId: id, estado: "redactando" })).toBe(false);
    expect(await marcarFormulacionFallida({ formulacionId: id, error: "Otro error" })).toBe(false);
    expect(await fila(id)).toEqual({ estado: "fallida", error: "Vencida" });
  });
});
