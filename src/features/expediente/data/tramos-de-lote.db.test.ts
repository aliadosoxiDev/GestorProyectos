import { expect, it } from "vitest";
import { bloques, bloquesDeTramo } from "@/lib/ai/lotes";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { crearVersionDocumento } from "./crear-version-documento";
import { guardarTextoDocumento } from "./guardar-texto-documento";
import { tramosDeLote } from "./tramos-de-lote";

const TEXTO = Array.from({ length: 50 }, (_, i) => `[Página ${i + 1}]\nMatrícula de la sede ${i}, niñas y niños. `.repeat(20)).join("\n");

async function conTexto(proyectoId: string, texto: string, nombre = "soporte.pdf") {
  const doc = await crearDocumentoConVersion(proyectoId, nombre);
  await guardarTextoDocumento({ versionId: doc.versionId, texto, version: 3, estado: "texto", paginas: 50, sha256: "a".repeat(64) });
  return doc;
}

it("trae solo el tramo de cada segmento, con los mismos bloques que el texto entero", async () => {
  const { id: proyectoId } = await crearProyecto();
  const doc = await conTexto(proyectoId, TEXTO);
  const segmentos = [
    { versionId: doc.versionId, inicio: 0, fin: 4_000 },
    { versionId: doc.versionId, inicio: 4_000, fin: TEXTO.length },
  ];
  const tramos = await tramosDeLote(proyectoId, segmentos);
  expect(tramos.map((t) => t.indice)).toEqual([0, 1]);
  for (const [i, parte] of segmentos.entries()) {
    expect(tramos[i]).toMatchObject({ versionId: doc.versionId, nombre: "soporte.pdf", mimeType: "application/pdf", huella: huellaTexto(TEXTO), largo: TEXTO.length });
    expect(tramos[i].texto).toBe(TEXTO.slice(parte.inicio, parte.fin));
    expect(bloquesDeTramo(tramos[i], { huella: huellaTexto(TEXTO), longitud: TEXTO.length }, parte)).toEqual(bloques(TEXTO, parte));
  }
});

it("no trae versiones de otro proyecto ni las reemplazadas", async () => {
  const { id: proyectoId } = await crearProyecto();
  const doc = await conTexto(proyectoId, TEXTO);
  const ajeno = await conTexto((await crearProyecto()).id, TEXTO);
  expect(await tramosDeLote(proyectoId, [{ versionId: ajeno.versionId, inicio: 0, fin: 10 }])).toEqual([]);
  await crearVersionDocumento({
    proyectoId, documentoId: doc.id, origen: "manual", creadaPor: null,
    storagePath: crypto.randomUUID(), tamanoBytes: 20, mimeType: "application/pdf", sha256: null,
  });
  expect(await tramosDeLote(proyectoId, [{ versionId: doc.versionId, inicio: 0, fin: 10 }])).toEqual([]);
});

it("con caracteres fuera del plano básico el largo no coincide y el tramo no se usa", async () => {
  const { id: proyectoId } = await crearProyecto();
  const texto = "Sede 🏫 rural. " + TEXTO;
  const doc = await conTexto(proyectoId, texto);
  const parte = { versionId: doc.versionId, inicio: 100, fin: 2_000 };
  const [tramo] = await tramosDeLote(proyectoId, [parte]);
  expect(tramo.largo).toBe(texto.length - 1);
  expect(bloquesDeTramo(tramo, { huella: huellaTexto(texto), longitud: texto.length }, parte)).toBeNull();
});
