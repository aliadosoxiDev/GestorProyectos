import { describe, expect, it } from "vitest";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { FASES } from "@/features/catalogos/fases";
import { OPCIONES } from "@/features/catalogos/opciones-vinculacion";
import { diasRevision, etapasRevision, seguimientoRevision } from "./plazos";

const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

describe("plazos de revisión", () => {
  it("hay etapas para cada modalidad, fase y opción", () => {
    for (const modalidad of MODALIDADES)
      for (const fase of FASES)
        for (const opcion of OPCIONES) expect(etapasRevision({ modalidad, fase, opcion }).length).toBeGreaterThan(0);
  });

  it("en reconstrucción la revisión es más corta que en la ordinaria", () => {
    for (const fase of FASES) {
      const r = diasRevision({ modalidad: "oxi_reconstruccion", fase, opcion: "fiducia" });
      const o = diasRevision({ modalidad: "oxi_tradicional", fase, opcion: "fiducia" });
      expect(r).toBeLessThan(o);
    }
    expect(diasRevision({ modalidad: "oxi_reconstruccion", fase: "factibilidad", opcion: "fiducia" })).toBe(15);
    expect(diasRevision({ modalidad: "oxi_tradicional", fase: "factibilidad", opcion: "fiducia" })).toBe(28);
  });

  it("encadena las etapas en días hábiles desde la radicación", () => {
    // Radicado el viernes 4 de diciembre de 2026 a mediodía en Colombia.
    const s = seguimientoRevision(
      { modalidad: "oxi_reconstruccion", fase: "factibilidad", opcion: "fiducia", radicadoEn: new Date("2026-12-04T17:00:00Z") },
      new Date("2026-12-07T15:00:00Z"),
    );
    // ART 2 días: 7 y 9 (el 8 es festivo). ENC 8 más: hasta el 21. DNP 5 más: 22, 23, 24, 28, 29.
    expect(s.etapas.map((e) => iso(e.vence))).toEqual(["2026-12-09", "2026-12-21", "2026-12-29"]);
    expect(iso(s.vence)).toBe("2026-12-29");
    expect(s.diasTotales).toBe(15);
    expect(s.diasRestantes).toBe(14);
  });

  it("una etapa sin plazo no corre la fecha y queda sin vencimiento", () => {
    const s = seguimientoRevision({
      modalidad: "oxi_tradicional",
      fase: "prefactibilidad",
      opcion: "convenio",
      radicadoEn: new Date("2026-12-04T17:00:00Z"),
    });
    expect(s.etapas[0]?.vence).toBeNull();
    expect(s.diasTotales).toBe(15);
  });

  it("da días negativos cuando el plazo ya venció", () => {
    const s = seguimientoRevision(
      { modalidad: "oxi_reconstruccion", fase: "prefactibilidad", opcion: "fiducia", radicadoEn: new Date("2026-11-03T15:00:00Z") },
      new Date("2026-12-04T15:00:00Z"),
    );
    expect(s.diasRestantes).toBeLessThan(0);
  });
});
