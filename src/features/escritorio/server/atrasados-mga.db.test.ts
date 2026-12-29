import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";
import { alcances, ideaciones } from "@/db/schema";
import { confirmarCambioAlcance } from "@/features/alcance/data/confirmar-cambio-alcance";
import { marcarAlDia } from "@/features/alcance/data/marcar-al-dia";
import { obtenerAtrasados } from "@/features/alcance/data/obtener-atrasados";
import { proponerCambioAlcance } from "@/features/alcance/data/proponer-cambio-alcance";
import { armarModeloMga } from "@/features/mga/server/armar-modelo-mga";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";

it("volver a armar el modelo MGA lo pone al día solo si su idea ya lo está", async () => {
  const [{ id: proyectoId }, id] = await Promise.all([crearProyecto({ estado: "expediente", departamento: "Risaralda", municipios: ["Apía"] }), crearUsuario()]);
  const idear = (createdAt: Date) => db.insert(ideaciones).values({ proyectoId, estado: "aprobada", perfil: perfilBase, createdAt });
  await idear(new Date(Date.now() - 60_000));
  await armarModeloMga(proyectoId);
  const cambio = await proponerCambioAlcance({
    proyectoId, origen: "hugo", motivo: "Listado nuevo.", fuente: "sedes.xlsx", avisos: [], revisionBase: 0, propuestoPor: null,
    diferencia: { entran: [{ codigo: "1", nombre: "Uno", municipio: "Apía", grupo: null, componentes: [], concepto: null, soporte: null }], salen: [], cambian: [], municipios: null },
  });
  await confirmarCambioAlcance({ proyectoId, cambioId: cambio.id, usuario: { id, nombre: "Sara" } });
  const piezas = async () => (await obtenerAtrasados(proyectoId)).map((a) => a.pieza);
  expect(await piezas()).toEqual(["idea", "mga"]);

  await armarModeloMga(proyectoId);
  expect(await piezas()).toEqual(["idea", "mga"]);
  await marcarAlDia({ proyectoId, pieza: "idea", nombre: "Sara" });
  expect(await piezas()).toEqual([]);

  await db.update(alcances).set({ alDia: {} }).where(eq(alcances.proyectoId, proyectoId));
  await idear(new Date());
  expect(await piezas()).toEqual(["mga"]);
  await armarModeloMga(proyectoId);
  expect(await piezas()).toEqual([]);
});
