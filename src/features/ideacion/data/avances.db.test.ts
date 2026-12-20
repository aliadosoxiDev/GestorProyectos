import { expect, it } from "vitest";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { avanzarIdeacion } from "./avanzar-ideacion";
import { crearIdeacion } from "./crear-ideacion";
import { guardarAvance } from "./guardar-avance";
import { marcarIdeacionFallida } from "./marcar-ideacion-fallida";
import { recuperarAvance } from "./recuperar-avance";

it("recupera solo avances compatibles de un intento fallido del mismo proyecto", async () => {
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const { id } = await crearIdeacion({
    proyectoId: proyecto.id, iniciadaPor: await crearUsuario(), basadaEn: null, respuestas: [], indicaciones: null,
  });
  const posiciones = { filas: [], hallazgos: [{ versionId: "v", desde: 0, codigo: "costo" }] };
  await avanzarIdeacion({ ideacionId: id, estado: "ideando", investigacion: "Informe" });
  await guardarAvance(id, "web", null);
  await guardarAvance(id, "lote", posiciones);
  await guardarAvance(id, "lote", posiciones);
  expect(await recuperarAvance(proyecto.id, id, "lote")).toBeUndefined();
  await marcarIdeacionFallida({ ideacionId: id, error: "Interrumpida" });
  expect(await recuperarAvance(proyecto.id, id, "web")).toMatchObject({ investigacion: "Informe" });
  expect(await recuperarAvance(proyecto.id, id, "lote")).toMatchObject({ posiciones });
  expect(await recuperarAvance(proyecto.id, id, "otro")).toBeUndefined();
  expect(await recuperarAvance((await crearProyecto()).id, id, "lote")).toBeUndefined();
});
