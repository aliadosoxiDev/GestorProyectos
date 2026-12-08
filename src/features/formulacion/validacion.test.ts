import { describe, expect, it } from "vitest";
import type { ObservacionFormulacion } from "@/db/schema";
import { GRUPOS } from "./capitulos";
import { dictamen, gruposACorregir, observacionesDelGrupo } from "./validacion";

const obs = (capitulo: string, severidad: ObservacionFormulacion["severidad"]): ObservacionFormulacion => ({
  capitulo,
  severidad,
  detalle: `Falla en ${capitulo}.`,
  sugerencia: "Corregirlo.",
});

const validacion = (...observaciones: ObservacionFormulacion[]) => dictamen({ resumen: "Resumen.", observaciones });
const ids = (v: ReturnType<typeof validacion>) => gruposACorregir(v).map((g) => g.id);
const grupo = (id: (typeof GRUPOS)[number]["id"]) => GRUPOS.find((g) => g.id === id)!;

describe("gruposACorregir", () => {
  it("rehace solo los grupos con observaciones altas o medias", () => {
    expect(ids(validacion(obs("presupuesto", "alta"), obs("riesgos", "media"), obs("diagnostico", "baja")))).toEqual([
      "solucion",
      "gestion",
    ]);
  });

  it("si se corrige el planteamiento rehace todos, para que cuenten la misma historia", () => {
    expect(ids(validacion(obs("objetivos", "media")))).toEqual(GRUPOS.map((g) => g.id));
  });

  it("una observación general alta rehace todos y una media no rehace ninguno", () => {
    expect(ids(validacion(obs("general", "alta")))).toEqual(GRUPOS.map((g) => g.id));
    expect(ids(validacion(obs("general", "media")))).toEqual([]);
  });
});

describe("observacionesDelGrupo", () => {
  it("le pasa al grupo sus observaciones y las generales", () => {
    const texto = observacionesDelGrupo(validacion(obs("presupuesto", "alta"), obs("general", "media"), obs("riesgos", "alta")), grupo("solucion"));
    expect(texto).toContain("presupuesto");
    expect(texto).toContain("general");
    expect(texto).not.toContain("riesgos");
  });

  it("a un grupo sin observaciones le dice que se ajuste al planteamiento corregido", () => {
    const texto = observacionesDelGrupo(validacion(obs("objetivos", "alta")), grupo("gestion"));
    expect(texto).toContain("se corrigió el planteamiento");
  });
});
