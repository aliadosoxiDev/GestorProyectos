import { expect, it } from "vitest";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { expedienteConTexto, expedienteVigente } from "@/db/expediente";
import { guardarTextoDocumento } from "./guardar-texto-documento";
import { guardarFichaDocumento } from "./guardar-ficha-documento";
import { obtenerParaClasificar } from "./obtener-para-clasificar";
import { pendientesClasificacion } from "./pendientes-clasificacion";

it("conserva la ficha por versión, rechaza resultados obsoletos e invalida al cambiar el texto", async () => {
  const proyecto = await crearProyecto();
  const { versionId } = await crearDocumentoConVersion(proyecto.id);
  const guardar = (texto: string) => guardarTextoDocumento({
    versionId, texto, version: 3, estado: "texto", paginas: 1, sha256: "a".repeat(64),
  });
  const ficha = { categoria: "Otros", resumen: "Prueba", municipios: ["Apía"], muestra: false, modelo: "prueba" };
  await guardar("original");
  expect(await pendientesClasificacion(proyecto.id)).toHaveLength(1);
  await guardarFichaDocumento(versionId, "anterior", ficha);
  expect(await obtenerParaClasificar(versionId)).toMatchObject({ texto: "original" });
  await guardarFichaDocumento(versionId, "original", ficha);
  await guardar("original");
  expect(await pendientesClasificacion(proyecto.id)).toHaveLength(0);
  expect(await obtenerParaClasificar(versionId)).toBeUndefined();
  expect((await expedienteVigente(proyecto.id))[0].ficha).toEqual(ficha);
  expect((await expedienteConTexto(proyecto.id))[0].texto?.ficha).toEqual(ficha);
  await guardar("otro");
  expect(await pendientesClasificacion(proyecto.id)).toHaveLength(1);
  expect((await expedienteVigente(proyecto.id))[0].ficha).toBeNull();
});
