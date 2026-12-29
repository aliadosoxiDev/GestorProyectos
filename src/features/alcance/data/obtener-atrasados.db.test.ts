import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { confirmarCambioAlcance } from "./confirmar-cambio-alcance";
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
