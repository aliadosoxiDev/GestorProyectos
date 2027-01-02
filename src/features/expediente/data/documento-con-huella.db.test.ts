import { expect, it } from "vitest";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { documentoConHuella } from "./documento-con-huella";
import { eliminarDocumento } from "./eliminar-documento";

it("encuentra el documento vigente del proyecto con esa huella y no los eliminados ni los de otro proyecto", async () => {
  const proyecto = await crearProyecto();
  const otro = await crearProyecto();
  const huella = "b".repeat(64);
  await crearDocumentoConVersion(otro.id, "ajeno.pdf", huella);
  expect(await documentoConHuella(proyecto.id, huella)).toBeNull();

  const { id } = await crearDocumentoConVersion(proyecto.id, "matriz.xlsb", huella);
  expect(await documentoConHuella(proyecto.id, huella)).toEqual({ id, nombre: "matriz.xlsb" });
  expect(await documentoConHuella(proyecto.id, "c".repeat(64))).toBeNull();

  await eliminarDocumento(proyecto.id, id);
  expect(await documentoConHuella(proyecto.id, huella)).toBeNull();
});
