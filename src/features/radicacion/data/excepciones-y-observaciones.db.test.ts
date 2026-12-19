import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { excepcionesRadicacion } from "@/db/schema";
import { crearProyecto, crearRequisitos, crearUsuario } from "@test/db/fixtures";
import { listarObservaciones } from "./listar-observaciones";
import { registrarExcepcion } from "./registrar-excepcion";
import { registrarObservacion } from "./registrar-observacion";
import { responderObservacion } from "./responder-observacion";
import { retirarExcepcion } from "./retirar-excepcion";

describe("excepciones de radicación contra Postgres", () => {
  it("solo se registran en un requisito exceptuable y queda una vigente por requisito", async () => {
    const proyecto = await crearProyecto({ estado: "en_formulacion" });
    const usuarioId = await crearUsuario();
    const [norma, interno] = await crearRequisitos([{ codigo: "EXC-01" }, { codigo: "EXC-02", exceptuable: true }]);

    expect(await registrarExcepcion({ proyectoId: proyecto.id, requisitoId: norma.id, motivo: "No aplica en este caso", usuarioId })).toBe(false);
    expect(await registrarExcepcion({ proyectoId: proyecto.id, requisitoId: interno.id, motivo: "Primer motivo", usuarioId })).toBe(true);
    expect(await registrarExcepcion({ proyectoId: proyecto.id, requisitoId: interno.id, motivo: "Segundo motivo", usuarioId })).toBe(true);

    const filas = await db.select().from(excepcionesRadicacion).where(eq(excepcionesRadicacion.proyectoId, proyecto.id));
    expect(filas).toHaveLength(2);
    const vigente = filas.find((f) => !f.retiradaEn)!;
    expect(vigente).toMatchObject({ codigo: "EXC-02", motivo: "Segundo motivo", registradaPor: usuarioId });

    expect(await retirarExcepcion({ proyectoId: proyecto.id, excepcionId: vigente.id, usuarioId })).toBe(true);
    // Ya retirada, no se retira otra vez.
    expect(await retirarExcepcion({ proyectoId: proyecto.id, excepcionId: vigente.id, usuarioId })).toBe(false);
  });
});

describe("observaciones de radicación contra Postgres", () => {
  it("se registran, se listan por fecha y se responden una sola vez", async () => {
    const proyecto = await crearProyecto({ estado: "radicado" });
    const usuarioId = await crearUsuario();
    const base = { proyectoId: proyecto.id, emisor: "art" as const, entidad: null, plazo: null, usuarioId };
    const segunda = await registrarObservacion({ ...base, texto: "Falta el certificado de sostenibilidad", recibidaEl: "2026-12-18", plazo: "2026-12-28" });
    await registrarObservacion({ ...base, texto: "La matriz de riesgos no está firmada", recibidaEl: "2026-12-10" });

    const lista = await listarObservaciones(proyecto.id);
    expect(lista.map((o) => o.recibidaEl)).toEqual(["2026-12-10", "2026-12-18"]);
    expect(lista[1]).toMatchObject({ plazo: "2026-12-28", respuesta: null, respondidaEn: null });

    const responder = () =>
      responderObservacion({ proyectoId: proyecto.id, observacionId: segunda.id, respuesta: "Se adjuntó el certificado", versionModeloId: null, usuarioId });
    expect(await responder()).toBe(true);
    expect(await responder()).toBe(false);
    expect((await listarObservaciones(proyecto.id))[1]).toMatchObject({ respuesta: "Se adjuntó el certificado" });
  });
});
