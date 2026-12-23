import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { limiteVencimiento } from "../domain/estados";
import { avanzarIdeacion } from "./avanzar-ideacion";
import { crearIdeacion } from "./crear-ideacion";
import { guardarIdea } from "./guardar-idea";
import { guardarPreguntasIdea } from "./guardar-preguntas-idea";
import { marcarIdeacionFallida } from "./marcar-ideacion-fallida";

async function enProceso() {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const ideacion = await crearIdeacion({
    proyectoId: proyecto.id,
    iniciadaPor: usuario,
    indicaciones: null,
    basadaEn: null,
    respuestas: [],
  });
  return { id: ideacion.id };
}

/** `updated_at` se pone solo al actualizar: se cambia con SQL para no pasar por `$onUpdate`. */
const sinAvanzarDesdeHace = (id: string, horas: number) =>
  db.execute(sql`update ideaciones set updated_at = now() - make_interval(hours => ${horas}) where id = ${id}`);

const fila = async (id: string) =>
  (await db.select({ estado: ideaciones.estado, error: ideaciones.error }).from(ideaciones).where(eq(ideaciones.id, id)))[0];

describe("ideaciones canceladas y vencidas contra Postgres", () => {
  it("no da por vencida una ideación que avanzó hace poco", async () => {
    const { id } = await enProceso();

    expect(await marcarIdeacionFallida({ ideacionId: id, error: "Vencida", sinAvanzarDesde: limiteVencimiento() })).toBe(false);
    expect((await fila(id)).estado).toBe("pendiente");
  });

  it("no da por vencida una ideación que espera respuestas del equipo", async () => {
    const { id } = await enProceso();
    await guardarPreguntasIdea({
      ideacionId: id,
      preguntas: [{ id: "p1", pregunta: "¿Zona?", porQue: "Cambia el alcance", opciones: [{ id: "a", texto: "Rural" }] }],
    });
    await sinAvanzarDesdeHace(id, 2);

    expect(await marcarIdeacionFallida({ ideacionId: id, error: "Vencida", sinAvanzarDesde: limiteVencimiento() })).toBe(false);
    expect((await fila(id)).estado).toBe("esperando_respuestas");
  });

  it("da por vencida la que no avanza hace rato y evita que una corrida vieja la reviva", async () => {
    const { id } = await enProceso();
    await sinAvanzarDesdeHace(id, 2);

    expect(await marcarIdeacionFallida({ ideacionId: id, error: "Vencida", sinAvanzarDesde: limiteVencimiento() })).toBe(true);
    expect(await avanzarIdeacion({ ideacionId: id, estado: "investigando" })).toBe(false);
    expect(
      await guardarPreguntasIdea({
        ideacionId: id,
        preguntas: [{ id: "p1", pregunta: "¿Zona?", porQue: "Cambia el alcance", opciones: [{ id: "a", texto: "Rural" }] }],
      }),
    ).toBe(false);
    expect(
      await guardarIdea({
        ideacionId: id,
        perfil: {} as never,
        validacion: { pasa: true, resumen: "ok", observaciones: [] },
        calculos: [],
        rondas: 1,
        modelo: "test",
        omitidos: [],
        consumo: { entrada: 0, salida: 0, cacheLectura: 0, cacheEscritura: 0, busquedasWeb: 0 },
      }),
    ).toBe(false);
    expect(await marcarIdeacionFallida({ ideacionId: id, error: "Otro error" })).toBe(false);
    expect(await fila(id)).toEqual({ estado: "fallida", error: "Vencida" });
  });

  it("cancelar una ideación en curso la deja fallida y no vuelve a cancelarse", async () => {
    const { id } = await enProceso();
    await avanzarIdeacion({ ideacionId: id, estado: "investigando" });

    expect(await marcarIdeacionFallida({ ideacionId: id, error: "Detenida" })).toBe(true);
    expect(await marcarIdeacionFallida({ ideacionId: id, error: "Otra" })).toBe(false);
    expect(await fila(id)).toEqual({ estado: "fallida", error: "Detenida" });
  });
});
