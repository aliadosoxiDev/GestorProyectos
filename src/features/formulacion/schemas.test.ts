import { describe, expect, it } from "vitest";
import { GRUPOS } from "./domain/capitulos";
import { revisionFormulacionSchema, salidaDelGrupo, salidaFormuladorSchema, type SalidaFormulador } from "./schemas";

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

describe("revisión de la formulación", () => {
  const datos = { formulacionId: "1a8f9dce-72c1-4cd2-a985-2b94ae34d905", aprobada: true, comentario: null };

  it("exige una edición válida solo para aprobar", () => {
    expect(revisionFormulacionSchema.safeParse(datos).success).toBe(false);
    for (const edicionRevisada of [-1, 1.5]) {
      expect(revisionFormulacionSchema.safeParse({ ...datos, edicionRevisada }).success).toBe(false);
    }
    expect(revisionFormulacionSchema.safeParse({ ...datos, edicionRevisada: 0 }).success).toBe(true);
    expect(revisionFormulacionSchema.safeParse({ ...datos, aprobada: false, comentario: "Ajustar el total" }).success).toBe(true);
  });
});
