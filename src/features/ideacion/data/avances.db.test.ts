import { expect, it } from "vitest";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { avanzarIdeacion } from "./avanzar-ideacion";
import { crearIdeacion } from "./crear-ideacion";
import { guardarAvance } from "./guardar-avance";
import { marcarIdeacionFallida } from "./marcar-ideacion-fallida";
import { recuperarAvance } from "./recuperar-avance";

async function nuevaIdeacion(proyectoId: string) {
  return crearIdeacion({ proyectoId, iniciadaPor: await crearUsuario(), basadaEn: null, respuestas: [], indicaciones: null });
}

it("recupera solo avances compatibles de un intento fallido del mismo proyecto", async () => {
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const { id } = await nuevaIdeacion(proyecto.id);
  const posiciones = { filas: [], hallazgos: [{ versionId: "v", desde: 0, codigo: "costo" }] };
  await avanzarIdeacion({ ideacionId: id, estado: "ideando", investigacion: "Informe" });
  await guardarAvance(id, "web", null);
  await guardarAvance(id, "lote", posiciones);
  await guardarAvance(id, "lote", posiciones);
  expect(await recuperarAvance(proyecto.id, "lote")).toBeUndefined();
  await marcarIdeacionFallida({ ideacionId: id, error: "Interrumpida" });
  expect(await recuperarAvance(proyecto.id, "web")).toMatchObject({ investigacion: "Informe" });
  expect(await recuperarAvance(proyecto.id, "lote")).toMatchObject({ posiciones });
  expect(await recuperarAvance(proyecto.id, "otro")).toBeUndefined();
  expect(await recuperarAvance((await crearProyecto()).id, "lote")).toBeUndefined();
});

it("conserva los lotes de un intento anterior aunque el último fallara antes de leerlos", async () => {
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const primero = await nuevaIdeacion(proyecto.id);
  const antiguas = { filas: [], hallazgos: [{ versionId: "v", desde: 0, codigo: "costo" }] };
  await guardarAvance(primero.id, "lote", antiguas);
  await marcarIdeacionFallida({ ideacionId: primero.id, error: "Interrumpida" });

  const segundo = await nuevaIdeacion(proyecto.id);
  await marcarIdeacionFallida({ ideacionId: segundo.id, error: "Falló al investigar" });
  expect(await recuperarAvance(proyecto.id, "lote")).toMatchObject({ posiciones: antiguas });

  // Con la misma clave en dos intentos gana el más reciente.
  const tercero = await nuevaIdeacion(proyecto.id);
  const recientes = { filas: [{ versionId: "v", indices: [1] }], hallazgos: [] };
  await guardarAvance(tercero.id, "lote", recientes);
  await marcarIdeacionFallida({ ideacionId: tercero.id, error: "Interrumpida" });
  expect(await recuperarAvance(proyecto.id, "lote")).toMatchObject({ posiciones: recientes });
});
