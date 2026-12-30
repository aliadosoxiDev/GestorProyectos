import { describe, expect, it } from "vitest";
import type { ActivoAlcance, DiferenciaAlcance, PerfilIdea } from "@/db/schema";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { alcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { fallasDeAlcance, observacionesDeAlcance, textoAlcanceIdeador } from "./alcance-idea";

const PORTATIL = "Computador portátil";
const sede = (codigo: string, municipio: string, componentes: ActivoAlcance["componentes"]): ActivoAlcance => ({ codigo, nombre: `Sede ${codigo}`, municipio, grupo: null, componentes, concepto: null, soporte: null });
const nada: DiferenciaAlcance = { entran: [], salen: [], cambian: [], municipios: null };
const activos = Array.from({ length: 12 }, (_, i) => sede(String(i), i < 6 ? "Apía" : "Belén de Umbría", [{ nombre: PORTATIL, cantidad: 100 }]));
const saleBalboa: DiferenciaAlcance = { ...nada, salen: [{ codigo: "x", nombre: "X", municipio: "Balboa" }], municipios: { antes: ["Apía", "Balboa", "Belén", "Belén de Umbría"], despues: ["Apía", "Belén de Umbría"] } };
const base = { activos, revision: 2, municipios: ["Apía", "Belén de Umbría"] };
const alcance = alcanceConfirmado(base, [{ estado: "confirmado", diferencia: saleBalboa }])!;
const perfil = (cambios: Partial<PerfilIdea>): PerfilIdea => ({ ...perfilBase, nombre: "Dotación de equipos", localizacion: "Apía y Belén de Umbría, Risaralda", ...cambios });
const conTotales = { descripcion: "Entrega 1.200 portátiles en 12 sedes [1].", productos: [] };

describe("alcanceConfirmado", () => {
  it("sin un alcance confirmado no hay nada que usar", () => {
    expect(alcanceConfirmado({ ...base, revision: 0 }, [])).toBeNull();
  });

  it("lleva los totales y lo que salió, sin contar lo que solo se propuso ni lo que volvió a entrar", () => {
    expect(alcance.texto).toContain(`${PORTATIL}: 1200 unidades en 12 sedes o activos`);
    expect(alcance.municipiosQueSalieron).toEqual(["Balboa", "Belén"]);
    expect(alcanceConfirmado(base, [{ estado: "pendiente", diferencia: saleBalboa }])!.municipiosQueSalieron).toEqual([]);
    expect(alcanceConfirmado({ ...base, municipios: [...base.municipios, "Balboa", "Belén"] }, [{ estado: "confirmado", diferencia: saleBalboa }])!.municipiosQueSalieron).toEqual([]);
  });

  it("dice qué componente sacó el equipo, para no confundirlo con uno que falta por cargar", () => {
    const campo = (nombre: string) => ({ campo: nombre, antes: "1", despues: null });
    const diferencia: DiferenciaAlcance = { ...nada, cambian: [{ codigo: "0", nombre: "Sede 0", municipio: "Apía", campos: [campo("Conectividad"), campo("Concepto"), campo(PORTATIL)], queda: activos[0] }] };
    expect(textoAlcanceIdeador(alcanceConfirmado(base, [{ estado: "confirmado", diferencia }])!)).toContain("Componentes que salieron: Conectividad.");
  });
});

describe("observacionesDeAlcance", () => {
  it("no observa una idea con los totales y los municipios de hoy, ni sin alcance", () => {
    expect(observacionesDeAlcance(perfil({ alternativa: conTotales }), alcance)).toEqual([]);
    expect(observacionesDeAlcance(perfil({}), null)).toEqual([]);
  });

  it("señala el municipio que salió, y no lo confunde con otro que lo contiene", () => {
    const [o, ...resto] = observacionesDeAlcance(perfil({ alternativa: conTotales, localizacion: "Apía, Balboa y Belén de Umbría" }), alcance);
    expect(resto).toEqual([]);
    expect(o).toMatchObject({ severidad: "media", origen: "codigo", detalle: expect.stringMatching(/^La localización.*\(Balboa\)\.$/) });
  });

  it("señala los totales que la idea no escribe", () => {
    const [o] = observacionesDeAlcance(perfil({ alternativa: { descripcion: "Entrega 2.300 portátiles en 12 sedes [1].", productos: [] } }), alcance);
    expect(o.detalle).toContain(`1200 de ${PORTATIL}`);
    expect(o.detalle).not.toContain("12 sedes");
  });

  it("no exige un total que el equipo tiene por confirmar", () => {
    const dudosos = activos.map((a) => ({ ...a, componentes: [{ nombre: PORTATIL, cantidad: 100, porConfirmar: true as const }] }));
    expect(observacionesDeAlcance(perfil({ alternativa: { descripcion: "Cubre 12 sedes.", productos: [] } }), alcanceConfirmado({ ...base, activos: dudosos }, []))).toEqual([]);
  });
});

describe("fallasDeAlcance", () => {
  const campos = (cambios: Partial<PerfilIdea>) => fallasDeAlcance(perfil(cambios), alcance).map((f) => f.campo);

  it("señala cada texto que se copia al modelo MGA y cuenta el alcance de antes", () => {
    expect(campos({ causas: ["El diagnóstico sobre las 306 sedes registra equipos obsoletos [1]."] })).toEqual(["causas"]);
    expect(campos({ objetivosEspecificos: ["Formar a los docentes que se confirmen para el alcance vigente."] })).toEqual(["objetivosEspecificos"]);
    expect(campos({ objetivosEspecificos: ["Entregar muebles, cuyo número se confirma en la carpeta Alcance."] })).toEqual(["objetivosEspecificos"]);
    expect(campos({ poblacion: { ...perfilBase.poblacion, descripcion: "Estudiantes de 12 sedes, sin los 863 de Balboa." } })).toEqual(["poblacion"]);
  });

  it("deja contar el cambio en los vacíos y la alternativa, y acepta las cifras de hoy", () => {
    expect(campos({ causas: ["En las 12 sedes de 2 municipios los equipos son obsoletos."], vacios: ["El dato se levantó sobre las 306 sedes del alcance anterior."], alternativa: { descripcion: "El documento dimensionó 306 sedes, con Balboa.", productos: [] } })).toEqual([]);
    expect(fallasDeAlcance(perfil({ causas: ["306 sedes"] }), null)).toEqual([]);
  });
});
