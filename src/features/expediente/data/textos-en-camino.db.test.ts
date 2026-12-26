import { expect, it } from "vitest";
import { db } from "@/db";
import { textosDocumento } from "@/db/schema";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { textosEnCamino } from "./textos-en-camino";

it("cuenta los recién llegados sin texto y deja de esperarlos cuando pasa el plazo", async () => {
  const { id } = await crearProyecto();
  await crearDocumentoConVersion(id, "sin-texto.pdf");
  const leido = await crearDocumentoConVersion(id, "leido.pdf");
  await db.insert(textosDocumento).values({ versionId: leido.versionId, version: 1, estado: "sin_texto", paginas: 1 });

  expect(await textosEnCamino(id)).toBe(1);
  expect(await textosEnCamino(id, new Date(Date.now() + 16 * 60_000))).toBe(0);
});
