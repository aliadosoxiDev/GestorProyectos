import { describe, expect, it } from "vitest";
import type { Cronograma, Presupuesto } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { guardarPresupuesto } from "./guardar-presupuesto";
import { marcarArmando } from "./marcar-armando";
import { marcarFallido } from "./marcar-fallido";
import { obtenerPresupuesto } from "./obtener-presupuesto";
import { solicitarArmado } from "./solicitar-armado";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { presupuestos } from "@/db/schema";
import { MINUTOS_ARMADO_VENCIDO } from "../domain/estado";

const presupuesto = (porcentajeContingente: number): Presupuesto => ({
  componentes: [],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente,
  fuenteContingente: null,
});

const cronograma: Cronograma = { actividades: [] };

describe("presupuesto contra Postgres", () => {
  it("crea el primero, sube la versión al guardar y no pisa un cambio que no se leyó", async () => {
    const proyecto = await crearProyecto();
    const paula = await crearUsuario();
    expect(await obtenerPresupuesto(proyecto.id)).toBeNull();

    const hugo = await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.05), cronograma, version: 0, editadoPor: null });
    expect(hugo).toEqual({ guardado: true, version: 1 });

    const equipo = await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.08), cronograma, version: 1, editadoPor: paula });
    expect(equipo).toEqual({ guardado: true, version: 2 });

    // Hugo leyó la versión 1: su corrida no se guarda encima de lo que hizo el equipo.
    const tarde = await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.1), cronograma, version: 1, editadoPor: null });
    expect(tarde).toEqual({ guardado: false });

    const fila = await obtenerPresupuesto(proyecto.id);
    expect(fila).toMatchObject({ estado: "listo", version: 2, editadoPor: paula, presupuesto: { porcentajeContingente: 0.08 } });
  });

  it("guardar como Hugo no borra al último editor", async () => {
    const proyecto = await crearProyecto();
    const paula = await crearUsuario();
    await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.05), cronograma, version: 0, editadoPor: paula });
    await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.1), cronograma, version: 1, editadoPor: null });
    expect(await obtenerPresupuesto(proyecto.id)).toMatchObject({ version: 2, editadoPor: paula });
  });

  it("Hugo marca que está armando sin tocar la versión, guarda su corrida y deja el error si falla", async () => {
    const proyecto = await crearProyecto();
    await marcarArmando(proyecto.id);
    expect(await obtenerPresupuesto(proyecto.id)).toMatchObject({ estado: "armando", version: 0, presupuesto: null });

    const corrida = { modelo: "claude-sonnet-5-5", tokensEntrada: 100, tokensSalida: 20, observaciones: ["Sin cotizaciones"], documentosOmitidos: [] };
    await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.05), cronograma, version: 0, editadoPor: null, corrida });
    expect(await obtenerPresupuesto(proyecto.id)).toMatchObject({ estado: "listo", version: 1, ...corrida });

    // Volver a armar deja a la vista lo que había, y si falla también.
    await marcarArmando(proyecto.id);
    await marcarFallido({ proyectoId: proyecto.id, error: "Sin conexión" });
    expect(await obtenerPresupuesto(proyecto.id)).toMatchObject({
      estado: "fallido",
      error: "Sin conexión",
      version: 1,
      presupuesto: { porcentajeContingente: 0.05 },
    });
  });

  it("un guardado del equipo no cambia el estado mientras Hugo arma", async () => {
    const proyecto = await crearProyecto();
    const paula = await crearUsuario();
    await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.05), cronograma, version: 0, editadoPor: null });
    await marcarArmando(proyecto.id);
    await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.08), cronograma, version: 1, editadoPor: paula });
    expect(await obtenerPresupuesto(proyecto.id)).toMatchObject({ estado: "armando", version: 2, editadoPor: paula });
  });

  it("pedir que lo arme lo deja armando de una vez, y un segundo pedido no entra", async () => {
    const proyecto = await crearProyecto();
    expect(await solicitarArmado(proyecto.id)).toBe(true);
    expect(await obtenerPresupuesto(proyecto.id)).toMatchObject({ estado: "armando", version: 0, presupuesto: null });
    expect(await solicitarArmado(proyecto.id)).toBe(false);

    // Con una corrida terminada o fallida se puede volver a pedir, y conserva lo guardado.
    await guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(0.05), cronograma, version: 0, editadoPor: null });
    expect(await solicitarArmado(proyecto.id)).toBe(true);
    await marcarFallido({ proyectoId: proyecto.id, error: "Sin conexión" });
    expect(await solicitarArmado(proyecto.id)).toBe(true);
    expect(await obtenerPresupuesto(proyecto.id)).toMatchObject({ estado: "armando", error: null, version: 1, presupuesto: { porcentajeContingente: 0.05 } });
  });

  it("una corrida que pasó del tope se da por perdida y se puede volver a pedir", async () => {
    const proyecto = await crearProyecto();
    await solicitarArmado(proyecto.id);
    await db
      .update(presupuestos)
      .set({ armandoDesde: sql`now() - make_interval(mins => ${MINUTOS_ARMADO_VENCIDO + 1})` })
      .where(sql`${presupuestos.proyectoId} = ${proyecto.id}`);
    expect(await solicitarArmado(proyecto.id)).toBe(true);
    const fila = await obtenerPresupuesto(proyecto.id);
    expect(Date.now() - fila!.armandoDesde!.getTime()).toBeLessThan(60_000);
  });

  it("dos primeros guardados a la vez: solo entra uno", async () => {
    const proyecto = await crearProyecto();
    const intentos = await Promise.all(
      [0.05, 0.1].map((p) => guardarPresupuesto({ proyectoId: proyecto.id, presupuesto: presupuesto(p), cronograma, version: 0, editadoPor: null })),
    );
    expect(intentos.filter((r) => r.guardado)).toHaveLength(1);
  });
});
