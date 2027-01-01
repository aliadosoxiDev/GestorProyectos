import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { formulaciones, hilos, mensajesFase, presupuestos, type CapituloDocumento, type EdicionFase } from "@/db/schema";
import { agregarMensajeFase } from "@/features/agentes/data/agregar-mensaje-fase";
import { deshacerEdicionFase } from "@/features/agentes/data/deshacer-edicion-fase";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { entregaGuardada, guardarCambio, type CambioDeClaude } from "./guardar-cambio";

const capitulo = (texto: string): CapituloDocumento => ({ id: "justificacion", bloques: [{ tipo: "parrafo", texto }], apartados: [] });
let proyectoId: string;
let usuarioId: string;
let formulacionId: string;

beforeEach(async () => {
  usuarioId = await crearUsuario();
  proyectoId = (await crearProyecto({ estado: "en_formulacion" })).id;
  const documento = { nombreCorto: "Sedes", duracionMeses: 8, capitulos: [capitulo("Hay 12 sedes.")], arbolProblemas: null, arbolObjetivos: null, vacios: [] };
  [{ id: formulacionId }] = await db.insert(formulaciones).values({ proyectoId, estado: "esperando_revision", documento }).returning({ id: formulaciones.id });
});

const edicion = (antes: string, despues: string): EdicionFase => ({
  tipo: "capitulo", formulacionId, capitulo: "justificacion", antes: capitulo(antes), despues: capitulo(despues), fragmentos: [{ antes, despues }],
});
const cambio = (antes: string, despues: string, otro: Partial<CambioDeClaude> = {}): CambioDeClaude => ({
  proyectoId, usuarioId, fase: "formulacion", pieza: `documento:${formulacionId}`, chat: "Claude: Documento técnico", entrega: ["editar", antes, despues],
  equipo: "Cambié un capítulo desde Claude", hugo: "**Nota escrita en Claude.** Listo.", edicion: [edicion(antes, despues)], ...otro,
});
const texto = async () => {
  const [f] = await db.select().from(formulaciones).where(eq(formulaciones.id, formulacionId));
  return { texto: (f.documento!.capitulos[0].bloques[0] as { texto: string }).texto, ediciones: f.edicionesDocumento };
};
const mensajes = () => db.select().from(mensajesFase).orderBy(mensajesFase.createdAt);

describe("guardarCambio", () => {
  it("guarda el cambio con su mensaje, y el equipo lo deshace como uno de Hugo", async () => {
    expect((await guardarCambio(cambio("Hay 12 sedes.", "Hay 14 sedes."))).resultado).toBe("guardado");
    expect(await texto()).toEqual({ texto: "Hay 14 sedes.", ediciones: 1 });
    const [equipo, hugo] = await mensajes();
    expect(equipo).toMatchObject({ de: "equipo", autor: usuarioId });
    expect(hugo).toMatchObject({ de: "hugo", respondeA: equipo.id });
    expect((await deshacerEdicionFase({ proyectoId, mensajeId: hugo.id, usuarioId })).resultado).toBe("deshecha");
    expect((await texto()).texto).toBe("Hay 12 sedes.");
    // Un reintento tardío no vuelve a poner lo que el equipo quitó.
    expect((await guardarCambio(cambio("Hay 12 sedes.", "Hay 14 sedes."))).resultado).toBe("deshecho");
    expect((await texto()).texto).toBe("Hay 12 sedes.");
  });

  it("la misma entrega a la vez entra una sola vez", async () => {
    const dos = await Promise.all([1, 2].map(() => guardarCambio(cambio("Hay 12 sedes.", "Hay 14 sedes."))));
    expect(dos.map((r) => r.resultado).toSorted()).toEqual(["guardado", "ya_estaba"]);
    expect((await texto()).ediciones).toBe(1);
    expect(await mensajes()).toHaveLength(2);
    expect(await entregaGuardada({ proyectoId, usuarioId, entrega: ["editar", "Hay 12 sedes.", "Hay 14 sedes."] })).toBe("ya_estaba");
  });

  it("de dos entregas distintas sobre lo mismo entra una, y la otra no deja nada", async () => {
    const dos = await Promise.all(["Hay 14 sedes.", "Hay 15 sedes."].map((d) => guardarCambio(cambio("Hay 12 sedes.", d, { pieza: d }))));
    expect(dos.map((r) => r.resultado).toSorted()).toEqual(["cambio", "guardado"]);
    expect(await mensajes()).toHaveLength(2);
    expect(await db.select().from(hilos)).toHaveLength(1);
  });

  it("si una parte no se puede, no entra ninguna", async () => {
    const r = await guardarCambio(cambio("", "", { edicion: [edicion("Hay 12 sedes.", "Hay 14 sedes."), edicion("Otra cosa", "Nada")] }));
    expect(r.resultado).toBe("cambio");
    expect(await texto()).toEqual({ texto: "Hay 12 sedes.", ediciones: 0 });
    expect(await mensajes()).toHaveLength(0);
  });

  it("no cambia nada mientras Hugo contesta en otro chat, y la respuesta de Hugo entra completa", async () => {
    const [hilo] = await db.insert(hilos).values({ proyectoId, fase: "formulacion", titulo: "Chat del equipo" }).returning();
    const pregunta = crypto.randomUUID();
    await agregarMensajeFase({ id: pregunta, hiloId: hilo.id, de: "equipo", texto: "Cambia las sedes", en: new Date().toISOString(), autor: usuarioId, respondeA: null });
    expect((await guardarCambio(cambio("Hay 12 sedes.", "Hay 14 sedes."))).resultado).toBe("hugo_contesta");
    // Una revisión no cambia nada, así que no tiene que esperar.
    expect((await guardarCambio(cambio("a", "b", { edicion: [], entrega: ["revision"] }))).resultado).toBe("guardado");
    await agregarMensajeFase({ id: crypto.randomUUID(), hiloId: hilo.id, de: "hugo", texto: "Listo", en: new Date().toISOString(), autor: null, respondeA: pregunta, edicion: [edicion("Hay 12 sedes.", "Hay 13 sedes.")] });
    expect((await texto()).texto).toBe("Hay 13 sedes.");
  });

  it("los cambios de la misma pieza quedan en un chat", async () => {
    await guardarCambio(cambio("Hay 12 sedes.", "Hay 14 sedes."));
    await guardarCambio(cambio("Hay 14 sedes.", "Hay 15 sedes."));
    expect(await db.select().from(hilos)).toHaveLength(1);
    expect(await mensajes()).toHaveLength(4);
  });

  it("del presupuesto entra todo el lote o nada", async () => {
    await db.insert(presupuestos).values({ proyectoId, estado: "listo", presupuesto: null });
    const r = await guardarCambio(cambio("", "", { entrega: ["p"], edicion: [{ tipo: "presupuesto", proyectoId, cifras: [] }] }));
    expect(r.resultado).toBe("cambio");
  });
});
