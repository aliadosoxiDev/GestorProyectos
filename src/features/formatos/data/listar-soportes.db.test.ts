import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";
import { documentos, versionesDocumento } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { listarSoportes } from "./listar-soportes";

it("trae lo que subió el equipo o vino de Drive, no lo que escribió Hugo ni lo eliminado", async () => {
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const usuario = await crearUsuario();
  const crear = async (nombre: string, autor: string | null, datos: { origen?: "drive"; eliminadoEn?: Date } = {}) => {
    const [doc] = await db.insert(documentos).values({ proyectoId: proyecto.id, nombre, subidoPor: autor, ...datos }).returning();
    const [version] = await db
      .insert(versionesDocumento)
      .values({ documentoId: doc.id, numero: 1, storagePath: `${proyecto.id}/${nombre}`, mimeType: "application/pdf", tamanoBytes: 1, creadaPor: autor })
      .returning();
    await db.update(documentos).set({ versionActualId: version.id }).where(eq(documentos.id, doc.id));
  };
  await crear("a mano.pdf", usuario);
  await crear("de drive.pdf", null, { origen: "drive" });
  await crear("de hugo.pdf", null);
  await crear("eliminado.pdf", usuario, { eliminadoEn: new Date() });

  expect((await listarSoportes(proyecto.id)).map((d) => d.nombre)).toEqual(["a mano.pdf", "de drive.pdf"]);
});
