import { expect, it, vi } from "vitest";
import type { PerfilIdea } from "@/db/schema";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { type AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { corregirCitasConExpediente, cotejoConExpediente } from "./cotejo-expediente";

vi.mock("@/features/expediente/data/textos-de-versiones", () => ({
  textosDeVersiones: async (ids: string[]) => ids.map((versionId) => ({ versionId, texto: "Se entregan 2.300 equipos en 306 sedes" })),
}));

const alcance: AlcanceConfirmado = { texto: "Sedes o activos: 161.\n- Portátil: 1517 unidades", sedes: 161, componentes: [], municipios: [], municipiosQueSalieron: [], sedesQueSalieron: [] };
const expediente = [{ nombre: "Listado viejo.xlsx", versionId: "v1" }];
const fuente = (documento: string) => ({ titulo: documento, url: null, documento, aporta: "Sedes" });
const perfil = (cita: string): PerfilIdea => ({
  ...perfilBase,
  problema: `Se atienden 161 sedes con 1.517 equipos [${cita}].`,
  fuentes: [fuente("Listado viejo.xlsx"), fuente(DOCUMENTO_ALCANCE)],
});

it("las cifras citadas al alcance quedan respaldadas aunque el documento viejo traiga otras", async () => {
  const { texto, observaciones } = await cotejoConExpediente(perfil("2"), expediente, [], alcance);
  expect(observaciones).toEqual([]);
  expect(texto).toContain(`"1.517" en problema, citada a [2] ${DOCUMENTO_ALCANCE}: aparece`);
  // Citadas al documento viejo no lo están.
  expect((await cotejoConExpediente(perfil("1"), expediente, [], alcance)).observaciones).toHaveLength(1);
});

it("pasa al alcance la cita que apuntaba al documento viejo", async () => {
  const { perfil: corregido } = await corregirCitasConExpediente(perfil("1"), expediente, alcance);
  expect(corregido.problema).toContain("[2]");
});
