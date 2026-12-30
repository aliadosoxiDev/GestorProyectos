import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";
import { evaluaciones, ideaciones } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { confirmarCambioAlcance } from "./confirmar-cambio-alcance";
import { obtenerAlcanceConfirmado } from "./obtener-alcance-confirmado";
import { obtenerAtrasados } from "./obtener-atrasados";
import { proponerCambioAlcance } from "./proponer-cambio-alcance";

it("una idea nueva pone al día la ficha, y una rechazada no", async () => {
  const [{ id: proyectoId }, id] = await Promise.all([crearProyecto({ estado: "ideacion", departamento: "Risaralda", municipios: ["Apía"] }), crearUsuario()]);
  const idear = (estado: "aprobada" | "esperando_revision", createdAt: Date) => db.insert(ideaciones).values({ proyectoId, estado, perfil: perfilBase, createdAt }).returning({ id: ideaciones.id });
  await idear("aprobada", new Date(Date.now() - 60_000));
  const cambio = await proponerCambioAlcance({
    proyectoId, origen: "hugo", motivo: "Listado nuevo.", fuente: "sedes.xlsx", avisos: [], revisionBase: 0, propuestoPor: null,
    diferencia: { entran: [{ codigo: "1", nombre: "Uno", municipio: "Apía", grupo: null, componentes: [], concepto: null, soporte: null }], salen: [], cambian: [], municipios: null },
  });
  await confirmarCambioAlcance({ proyectoId, cambioId: cambio.id, usuario: { id, nombre: "Sara" } });
  const piezas = async () => (await obtenerAtrasados(proyectoId)).map((a) => a.pieza);
  expect(await piezas()).toEqual(["idea"]);

  const [nueva] = await idear("esperando_revision", new Date(Date.now() + 60_000));
  expect(await piezas()).toEqual([]);
  await db.update(ideaciones).set({ estado: "rechazada" }).where(eq(ideaciones.id, nueva.id));
  expect(await piezas()).toEqual(["idea"]);
});

it("una evaluación de requisitos anterior al cambio queda atrás, y una que falló no la pone al día", async () => {
  const [{ id: proyectoId }, id] = await Promise.all([crearProyecto({ departamento: "Risaralda", municipios: ["Apía", "Balboa"] }), crearUsuario()]);
  const evaluar = (estado: "aprobada" | "fallida" | "esperando_revision", createdAt: Date) => db.insert(evaluaciones).values({ proyectoId, estado, createdAt });
  await evaluar("aprobada", new Date(Date.now() - 60_000));
  const sede = (codigo: string, nombre: string) => ({ codigo, nombre, municipio: "Apía", grupo: null, componentes: [], concepto: null, soporte: null });
  const confirmar = async (revisionBase: number, entran: ReturnType<typeof sede>[], salen: { codigo: string; nombre: string; municipio: string }[]) => {
    const { id: cambioId } = await proponerCambioAlcance({ proyectoId, origen: "hugo", motivo: `Cambio ${revisionBase}.`, fuente: "sedes.xlsx", avisos: [], revisionBase, propuestoPor: null, diferencia: { entran, salen, cambian: [], municipios: null } });
    await confirmarCambioAlcance({ proyectoId, cambioId, usuario: { id, nombre: "Sara" } });
  };
  await confirmar(0, [sede("1", "Uno"), sede("2", "Dos")], []);
  await confirmar(1, [], [{ codigo: "2", nombre: "Dos", municipio: "Apía" }]);
  const piezas = async () => (await obtenerAtrasados(proyectoId)).map((a) => a.pieza);
  expect(await piezas()).toEqual(["evaluacion"]);
  expect((await obtenerAlcanceConfirmado(proyectoId))?.sedesQueSalieron).toEqual(["Dos, Apía (2)"]);

  await evaluar("fallida", new Date(Date.now() + 60_000));
  expect(await piezas()).toEqual(["evaluacion"]);
  await evaluar("esperando_revision", new Date(Date.now() + 120_000));
  expect(await piezas()).toEqual([]);
});
