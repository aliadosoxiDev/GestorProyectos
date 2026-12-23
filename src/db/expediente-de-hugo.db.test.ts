import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";
import { expedienteConMetadatos, expedienteVigente } from "@/db/expediente";
import { certificados, documentos, versionesDocumento } from "@/db/schema";
import { crearDocumentoConVersion, crearProyecto, crearUsuario } from "@test/db/fixtures";

it("marca lo que escribió Hugo hasta que alguien sube su propia versión", async () => {
  const { id: proyectoId } = await crearProyecto();
  const original = await crearDocumentoConVersion(proyectoId, "Diagnóstico.pdf");
  const cotizacion = await crearDocumentoConVersion(proyectoId, "Solicitud de cotización.docx");
  const [fila] = await db.select().from(versionesDocumento).where(eq(versionesDocumento.id, cotizacion.versionId));
  await db.update(versionesDocumento).set({ creadaPor: null }).where(eq(versionesDocumento.documentoId, fila.documentoId));
  await db.insert(certificados).values({ proyectoId, tipo: "cotizacion", ambito: "Conectividad", documentoId: fila.documentoId });

  const marcas = async () => Object.fromEntries((await expedienteVigente(proyectoId)).map((d) => [d.nombre, d.deHugo]));
  expect(await marcas()).toEqual({ "Diagnóstico.pdf": false, "Solicitud de cotización.docx": true });
  expect((await expedienteConMetadatos(proyectoId)).map((d) => d.deHugo).sort()).toEqual([false, true]);
  expect(original.versionId).not.toBe(cotizacion.versionId);

  const [firmada] = await db
    .insert(versionesDocumento)
    .values({ documentoId: fila.documentoId, numero: 2, storagePath: `${proyectoId}/firmada.docx`, mimeType: fila.mimeType, tamanoBytes: 1, creadaPor: await crearUsuario() })
    .returning();
  await db.update(documentos).set({ versionActualId: firmada.id }).where(eq(documentos.id, fila.documentoId));
  expect(await marcas()).toEqual({ "Diagnóstico.pdf": false, "Solicitud de cotización.docx": false });
});
