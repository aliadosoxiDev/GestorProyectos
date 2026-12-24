import { describe, expect, it } from "vitest";
import { coincideFiltroMetrica } from "./metricas";

describe("coincideFiltroMetrica", () => {
  it("cuenta como revisión pendiente la evaluación, la idea y el documento técnico", () => {
    expect(coincideFiltroMetrica({ estado: "en_revision", actividadHugo: null }, "revision")).toBe(true);
    expect(coincideFiltroMetrica({ estado: "ideacion", actividadHugo: { estado: "por_revisar" } }, "revision")).toBe(true);
    expect(coincideFiltroMetrica({ estado: "en_formulacion", actividadHugo: { estado: "por_revisar" } }, "revision")).toBe(true);
  });

  it("no cuenta como revisión lo que Hugo trabaja ni sus preguntas, que tienen filtro propio", () => {
    expect(coincideFiltroMetrica({ estado: "ideacion", actividadHugo: null }, "revision")).toBe(false);
    expect(coincideFiltroMetrica({ estado: "ideacion", actividadHugo: { estado: "trabajando" } }, "revision")).toBe(false);
    expect(coincideFiltroMetrica({ estado: "ideacion", actividadHugo: { estado: "esperando_respuesta" } }, "revision")).toBe(false);
  });

  it("un proyecto cerrado cuenta como radicado y decidido, pero no como activo", () => {
    const cerrado = { estado: "rechazado" as const, actividadHugo: null };
    expect(coincideFiltroMetrica(cerrado, "activos")).toBe(false);
    expect(coincideFiltroMetrica(cerrado, "radicados")).toBe(true);
    expect(coincideFiltroMetrica(cerrado, "decididos")).toBe(true);
  });
});
