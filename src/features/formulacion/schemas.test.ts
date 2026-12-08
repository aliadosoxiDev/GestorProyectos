import { describe, expect, it } from "vitest";
import { GRUPOS } from "./capitulos";
import { salidaDelGrupo, salidaFormuladorSchema, type SalidaFormulador } from "./schemas";

const arbol = { centro: "Aulas en mal estado", efectos: [{ texto: "Deserción", hijos: [] }], causas: [{ texto: "Sin mantenimiento", hijos: [] }] };
const capitulo = (id: SalidaFormulador["capitulos"][number]["id"]) => ({ id, bloques: [], apartados: [] });

const salida = (cambios: Partial<SalidaFormulador> = {}): SalidaFormulador =>
  salidaFormuladorSchema.parse({
    capitulos: [capitulo("introduccion"), capitulo("diagnostico")],
    vacios: ["Matrícula 2025"],
    nombreCorto: "Sede Apía",
    duracionMeses: 8,
    arbolProblemas: arbol,
    arbolObjetivos: arbol,
    ...cambios,
  });

describe("salidaDelGrupo", () => {
  it("el planteamiento conserva sus capítulos, los datos generales y los árboles", () => {
    const r = salidaDelGrupo(salida(), GRUPOS[0]);
    expect(r.capitulos.map((c) => c.id)).toEqual(["introduccion"]);
    expect(r).toMatchObject({ vacios: ["Matrícula 2025"], nombreCorto: "Sede Apía", duracionMeses: 8, arbolProblemas: arbol, arbolObjetivos: arbol });
  });

  it("los demás grupos descartan los datos generales, los árboles y los capítulos de otro grupo", () => {
    const r = salidaDelGrupo(salida(), GRUPOS[1]);
    expect(r).toEqual({ capitulos: [capitulo("diagnostico")], vacios: ["Matrícula 2025"] });
  });

  it("un árbol en null no llega al planteamiento", () => {
    const r = salidaDelGrupo(salida({ arbolProblemas: null, nombreCorto: null }), GRUPOS[0]);
    expect(r.arbolProblemas).toBeUndefined();
    expect(r.nombreCorto).toBe("");
  });
});
