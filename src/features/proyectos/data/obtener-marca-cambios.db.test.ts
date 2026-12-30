import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";
import { certificados, hilos, ideaciones, planesCertificados } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { obtenerMarcaCambios } from "./obtener-marca-cambios";

it("la marca cambia con cada cosa que puede entrar desde Claude, y solo en su proyecto", async () => {
  const { id: proyectoId } = await crearProyecto();
  const { id: otro } = await crearProyecto({ nombre: "Otro proyecto" });
  const marcaDelOtro = await obtenerMarcaCambios(otro);

  const vistas = [await obtenerMarcaCambios(proyectoId)];
  expect(await obtenerMarcaCambios(proyectoId)).toBe(vistas[0]);
  const anotar = async () => vistas.push(await obtenerMarcaCambios(proyectoId));

  const [hilo] = await db.insert(hilos).values({ proyectoId, fase: "ideacion", titulo: "Claude: Sedes" }).returning();
  await anotar();
  const [idea] = await db.insert(ideaciones).values({ proyectoId }).returning();
  await anotar();
  await db.update(ideaciones).set({ estado: "esperando_respuestas" }).where(eq(ideaciones.id, idea.id));
  await anotar();
  await db.insert(planesCertificados).values({ proyectoId });
  await anotar();
  const [certificado] = await db.insert(certificados).values({ proyectoId, tipo: "prueba" }).returning();
  await anotar();
  await db.update(certificados).set({ estado: "listo" }).where(eq(certificados.id, certificado.id));
  await anotar();
  await db.delete(hilos).where(eq(hilos.id, hilo.id));
  await anotar();

  expect(new Set(vistas).size).toBe(8);
  expect(await obtenerMarcaCambios(otro)).toBe(marcaDelOtro);
});

it("un proyecto que no existe no tiene marca", async () => {
  expect(await obtenerMarcaCambios(crypto.randomUUID())).toBeNull();
});
