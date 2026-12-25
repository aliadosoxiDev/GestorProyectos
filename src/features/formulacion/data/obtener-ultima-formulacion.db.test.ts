import { expect, it } from "vitest";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { crearProyecto } from "@test/db/fixtures";
import { obtenerUltimaFormulacion } from "./obtener-ultima-formulacion";

it("una redacción detenida no tapa el documento anterior", async () => {
  const { id: proyectoId } = await crearProyecto();
  const crear = async (dia: number, valores: Partial<typeof formulaciones.$inferInsert>) =>
    (await db.insert(formulaciones).values({ proyectoId, createdAt: new Date(Date.UTC(2026, 11, dia)), ...valores }).returning({ id: formulaciones.id }))[0].id;
  const ultima = async () => (await obtenerUltimaFormulacion(proyectoId))?.id;

  const sola = await crear(1, { estado: "fallida", error: DETENIDO_POR_EL_EQUIPO });
  expect(await ultima()).toBe(sola);
  const anterior = await crear(2, { estado: "rechazada" });
  await crear(3, { estado: "fallida", error: DETENIDO_POR_EL_EQUIPO });
  expect(await ultima()).toBe(anterior);
  const fallida = await crear(4, { estado: "fallida", error: null });
  expect(await ultima()).toBe(fallida);
});
