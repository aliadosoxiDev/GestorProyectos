import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { mensajesFase, mensajesHilo } from "@/db/schema";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { crearIdeacion } from "./crear-ideacion";
import { obtenerInsumosIdeacion } from "./obtener-insumos-ideacion";

describe("obtenerInsumosIdeacion contra Postgres", () => {
  it("trae lo que se habló en el chat antes de lanzar la primera idea, en orden", async () => {
    const usuario = await crearUsuario();
    const proyecto = await crearProyecto({ estado: "ideacion" });
    const { id: hiloId } = await asegurarHiloPrincipal({ proyectoId: proyecto.id, fase: "ideacion", creadoPor: usuario });
    const escribir = (de: "equipo" | "hugo", texto: string, desfaseMs: number) =>
      db.insert(mensajesHilo).values({ id: crypto.randomUUID(), hiloId, de, texto, createdAt: new Date(Date.now() + desfaseMs) });
    await escribir("hugo", "Quedan en reserva", -60_000);
    await escribir("equipo", "Excluye las sedes donadas", -120_000);
    await escribir("equipo", "Esto llegó después", 600_000);

    const base = { proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, respuestas: [], hiloId };
    const primera = await crearIdeacion({ ...base, basadaEn: null });
    const insumos = await obtenerInsumosIdeacion(primera.id);
    expect(insumos?.conversacion.map((m) => m.texto)).toEqual(["Excluye las sedes donadas", "Quedan en reserva"]);

    const ajuste = await crearIdeacion({ ...base, basadaEn: primera.id });
    expect((await obtenerInsumosIdeacion(ajuste.id))?.conversacion).toEqual([]);
  });

  it("junta lo hablado en Ideación de las dos tablas y deja por fuera lo de otra etapa", async () => {
    const usuario = await crearUsuario();
    const proyecto = await crearProyecto({ estado: "ideacion" });
    const { id: hiloId } = await asegurarHiloPrincipal({ proyectoId: proyecto.id, fase: "ideacion", creadoPor: usuario });
    const fila = (texto: string, desfaseMs: number) => ({ id: crypto.randomUUID(), hiloId, de: "equipo" as const, texto, createdAt: new Date(Date.now() + desfaseMs) });
    await db.insert(mensajesHilo).values(fila("De la tabla de antes", -90_000));
    await db.insert(mensajesFase).values([
      { ...fila("De la tabla común", -60_000), datos: { etapa: "ideacion" } },
      { ...fila("De Estructuración", -30_000), datos: { etapa: "estructuracion" } },
    ]);
    const { id } = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, respuestas: [], hiloId, basadaEn: null });
    expect((await obtenerInsumosIdeacion(id))?.conversacion.map((m) => m.texto)).toEqual(["De la tabla de antes", "De la tabla común"]);
  });
});
