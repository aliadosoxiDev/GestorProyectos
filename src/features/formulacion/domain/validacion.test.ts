import { describe, expect, it } from "vitest";
import type { ObservacionFormulacion } from "@/db/schema";
import { GRUPOS } from "./capitulos";
import type { SalidaGrupo } from "../schemas";
import { cambiosDelHilo, dictamen, gruposACorregir, observacionesDelGrupo } from "./validacion";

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

describe("observaciones del modelo MGA", () => {
  const delModelo = (capitulo: string): ObservacionFormulacion => ({ ...obs(capitulo, "alta"), origen: "modelo" });

  it("no mandan a redactar otra vez ni llegan al formulador, pero cuentan en el dictamen", () => {
    const v = validacion(delModelo("cadena"), obs("riesgos", "media"));
    expect(ids(v)).toEqual(["gestion"]);
    expect(observacionesDelGrupo(v, grupo("solucion"))).not.toContain("Falla en cadena");
    expect(v.observaciones).toHaveLength(2);
    expect(validacion(delModelo("cadena")).pasa).toBe(false);
  });
});

describe("cambiosDelHilo", () => {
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
    expect(cambiosDelHilo(nueva, version())).toEqual([]);
  });

  it("dice qué cambió entre los árboles, el nombre corto y la duración", () => {
    expect(cambiosDelHilo(version({ duracionMeses: 10 }), version())).toEqual(["duracion"]);
    expect(cambiosDelHilo(version({ nombreCorto: "Sede Apía" }), version())).toEqual(["nombre"]);
    expect(cambiosDelHilo(version({ arbolObjetivos: arbol("Infraestructura educativa adecuada") }), version())).toEqual(["arbol-objetivos"]);
    expect(cambiosDelHilo(version({ duracionMeses: 10, arbolProblemas: arbol("Aulas insuficientes") }), version())).toEqual([
      "duracion",
      "arbol-problemas",
    ]);
  });

  it("cambia si cambia el capítulo de objetivos, que los demás grupos también reciben", () => {
    const objetivos = (texto: string) => ({ id: "objetivos", bloques: [{ tipo: "parrafo" as const, texto }], apartados: [] });
    const antes = version({ capitulos: [objetivos("Mejorar las aulas de la sede.")] });
    expect(cambiosDelHilo(version({ capitulos: [objetivos("Mejorar las aulas y dotar la sede.")] }), antes)).toEqual(["objetivos"]);
    expect(cambiosDelHilo(version({ capitulos: [objetivos("Mejorar  las aulas de la sede.")] }), antes)).toEqual([]);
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
