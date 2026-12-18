import { expect, it } from "vitest";
import { db } from "@/db";
import { documentosBiblioteca, textosDocumento } from "@/db/schema";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { patronDeCita } from "../domain/normas";
import { normasConFuente } from "./normas-con-fuente";

it("encuentra la norma en la biblioteca o en el expediente del proyecto, no en el de otro", async () => {
  await db.insert(documentosBiblioteca).values({
    slug: "manual-normas", titulo: "Manual Operativo", descripcion: "", categoria: "normativa", archivo: "m.pdf", storagePath: "normas/m.pdf",
    mimeType: "application/pdf", tamanoBytes: 1, texto: "Según el artículo 238 de la LEY 1819 DE 2016 y el Decreto Legislativo 1389 de 2026.",
  });
  const { id: proyectoId } = await crearProyecto();
  const pot = await crearDocumentoConVersion(proyectoId, "pot.pdf");
  await db.insert(textosDocumento).values({ versionId: pot.versionId, version: 1, estado: "texto", texto: "ACUERDO No. 012\ndel 15 de marzo de 2016, por el cual se adopta el POT." });
  const { id: otroId } = await crearProyecto();
  const otro = await crearDocumentoConVersion(otroId, "otro.pdf");
  await db.insert(textosDocumento).values({ versionId: otro.versionId, version: 1, estado: "texto", texto: "Ley 1383 de 2010" });

  const patrones = [
    { numero: "1819", anio: "2016" },
    { numero: "1389", anio: "2026" },
    { numero: "12", anio: "2016" },
    { numero: "1383", anio: "2010" },
    { numero: "2545", anio: "2025" },
  ].map(patronDeCita);
  expect(await normasConFuente({ patrones, versionIds: [pot.versionId] })).toEqual([true, true, true, false, false]);
  expect(await normasConFuente({ patrones: [patronDeCita({ numero: "12", anio: "2016" })], versionIds: [] })).toEqual([false]);
  expect(await normasConFuente({ patrones: [], versionIds: [] })).toEqual([]);
});
