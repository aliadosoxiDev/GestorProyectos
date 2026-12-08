import { describe, expect, it } from "vitest";
import type { ObservacionFormulacion } from "@/db/schema";
import { GRUPOS } from "./capitulos";
import type { SalidaGrupo } from "./schemas";
import { conservarHilo, dictamen, gruposACorregir, observacionesDelGrupo } from "./validacion";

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

  it("si se corrige el problema o los objetivos rehace todos, para que cuenten la misma historia", () => {
    expect(ids(validacion(obs("objetivos", "media")))).toEqual(GRUPOS.map((g) => g.id));
    expect(ids(validacion(obs("problema", "alta")))).toEqual(GRUPOS.map((g) => g.id));
  });

  it("una observación en la introducción, la política o la justificación rehace solo el planteamiento", () => {
    expect(ids(validacion(obs("introduccion", "media"), obs("justificacion", "alta")))).toEqual(["planteamiento"]);
    expect(ids(validacion(obs("politica", "media"), obs("riesgos", "alta")))).toEqual(["planteamiento", "gestion"]);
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
    expect(texto).toContain("No hay observaciones sobre estos capítulos");
    expect(texto).toContain("Se corrigió el planteamiento");
  });

  it("también avisa del planteamiento corregido a un grupo que solo tiene observaciones generales", () => {
    const texto = observacionesDelGrupo(validacion(obs("general", "alta")), grupo("diagnostico"));
    expect(texto).toContain("general");
    expect(texto).toContain("Se corrigió el planteamiento");
  });

  it("al planteamiento le pide no tocar el hilo si la observación es de otro capítulo", () => {
    expect(observacionesDelGrupo(validacion(obs("introduccion", "media")), grupo("planteamiento"))).toContain("se quedan como están");
    expect(observacionesDelGrupo(validacion(obs("objetivos", "media")), grupo("planteamiento"))).not.toContain("se quedan como están");
  });
});

describe("conservarHilo", () => {
  const capitulo = (id: string, texto: string) => ({ id, bloques: [{ tipo: "parrafo" as const, texto }], apartados: [] });
  const arbol = (centro: string) => ({ centro, efectos: [], causas: [] });
  const version = (texto: string, vacios: string[]): SalidaGrupo => ({
    capitulos: ["introduccion", "politica", "justificacion", "problema", "objetivos"].map((id) => capitulo(id, `${id} ${texto}`)),
    vacios,
    nombreCorto: `Nombre ${texto}`,
    duracionMeses: texto === "nueva" ? 12 : 8,
    arbolProblemas: arbol(`problema ${texto}`),
    arbolObjetivos: arbol(`objetivo ${texto}`),
  });

  it("toma los capítulos corregidos y deja el hilo de la versión anterior", () => {
    const r = conservarHilo(version("nueva", ["sede"]), version("anterior", ["predio"]));

    const textos = Object.fromEntries(r.capitulos.map((c) => [c.id, c.bloques[0]]));
    expect(textos.introduccion).toEqual({ tipo: "parrafo", texto: "introduccion nueva" });
    expect(textos.problema).toEqual({ tipo: "parrafo", texto: "problema anterior" });
    expect(textos.objetivos).toEqual({ tipo: "parrafo", texto: "objetivos anterior" });
    expect(r).toMatchObject({
      nombreCorto: "Nombre anterior",
      duracionMeses: 8,
      arbolProblemas: arbol("problema anterior"),
      arbolObjetivos: arbol("objetivo anterior"),
    });
    expect(r.vacios).toEqual(["predio", "sede"]);
  });
});
