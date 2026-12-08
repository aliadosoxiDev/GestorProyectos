import { describe, expect, it } from "vitest";
import type { ObservacionFormulacion } from "@/db/schema";
import { GRUPOS } from "./capitulos";
import type { SalidaGrupo } from "./schemas";
import { cambiaElHilo, dictamen, gruposACorregir, observacionesDelGrupo } from "./validacion";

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

  it("una observación en un capítulo del planteamiento corrige solo el planteamiento", () => {
    expect(ids(validacion(obs("objetivos", "media"), obs("introduccion", "alta")))).toEqual(["planteamiento"]);
    expect(ids(validacion(obs("problema", "alta"), obs("riesgos", "alta")))).toEqual(["planteamiento", "gestion"]);
  });

  it("una observación general alta rehace todos y una media no rehace ninguno", () => {
    expect(ids(validacion(obs("general", "alta")))).toEqual(GRUPOS.map((g) => g.id));
    expect(ids(validacion(obs("general", "media")))).toEqual([]);
  });
});

describe("cambiaElHilo", () => {
  const arbol = (centro: string) => ({ centro, efectos: [{ texto: "Deserción escolar", hijos: [] }], causas: [{ texto: "Aulas en mal estado", hijos: [] }] });
  const version = (cambios: Partial<SalidaGrupo> = {}): SalidaGrupo => ({
    capitulos: [{ id: "introduccion", bloques: [{ tipo: "parrafo", texto: "Texto." }], apartados: [] }],
    vacios: [],
    nombreCorto: "Sede rural Apía",
    duracionMeses: 8,
    arbolProblemas: arbol("Baja calidad de la infraestructura educativa"),
    arbolObjetivos: arbol("Mejor infraestructura educativa"),
    ...cambios,
  });

  it("no cambia si solo se reescribieron los capítulos, los vacíos o el formato", () => {
    const nueva = version({
      capitulos: [{ id: "introduccion", bloques: [{ tipo: "parrafo", texto: "Otro texto." }], apartados: [] }],
      vacios: ["Matrícula 2025"],
      nombreCorto: "  Sede rural  Apía ",
      arbolProblemas: arbol("Baja calidad de la infraestructura  educativa"),
    });
    expect(cambiaElHilo(nueva, version())).toBe(false);
  });

  it("cambia si cambian los árboles, el nombre corto o la duración", () => {
    expect(cambiaElHilo(version({ duracionMeses: 10 }), version())).toBe(true);
    expect(cambiaElHilo(version({ nombreCorto: "Sede Apía" }), version())).toBe(true);
    expect(cambiaElHilo(version({ arbolObjetivos: arbol("Infraestructura educativa adecuada") }), version())).toBe(true);
  });

  it("cambia si cambia el capítulo de objetivos, que los demás grupos también reciben", () => {
    const objetivos = (texto: string) => ({ id: "objetivos", bloques: [{ tipo: "parrafo" as const, texto }], apartados: [] });
    const antes = version({ capitulos: [objetivos("Mejorar las aulas de la sede.")] });
    expect(cambiaElHilo(version({ capitulos: [objetivos("Mejorar las aulas y dotar la sede.")] }), antes)).toBe(true);
    expect(cambiaElHilo(version({ capitulos: [objetivos("Mejorar  las aulas de la sede.")] }), antes)).toBe(false);
  });
});

describe("observacionesDelGrupo", () => {
  it("le pasa al grupo sus observaciones y las generales", () => {
    const texto = observacionesDelGrupo(validacion(obs("presupuesto", "alta"), obs("general", "media"), obs("riesgos", "alta")), grupo("solucion"));
    expect(texto).toContain("presupuesto");
    expect(texto).toContain("general");
    expect(texto).not.toContain("riesgos");
  });

  it("si cambió el hilo, a los demás grupos les dice que se ajusten al planteamiento corregido", () => {
    const texto = observacionesDelGrupo(validacion(obs("objetivos", "alta")), grupo("gestion"), { hiloCambiado: true });
    expect(texto).toContain("No hay observaciones sobre estos capítulos");
    expect(texto).toContain("Se corrigió el planteamiento");
    expect(observacionesDelGrupo(validacion(obs("general", "alta")), grupo("gestion"))).not.toContain("Se corrigió el planteamiento");
  });

  it("al planteamiento le pide dejar el hilo como está salvo que una observación pida cambiarlo", () => {
    expect(observacionesDelGrupo(validacion(obs("introduccion", "media")), grupo("planteamiento"))).toContain("déjalos exactamente como están");
  });
});
