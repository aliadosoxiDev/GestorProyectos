import { describe, expect, it } from "vitest";
import type { EventoValorado, MatrizContingente, Presupuesto } from "@/db/schema";
import { cronogramaCompleto, partida, presupuestoCompleto } from "../../../../test/fixtures/presupuesto";
import { alertasPresupuesto } from "./alertas";
import { calcularPresupuesto } from "./calculo";
import { aplicarEdicion } from "./edicion";
import { matrizDePropuesta, observacionesDeRiesgos, propuestaRiesgosSchema, type PropuestaRiesgos } from "./propuesta-riesgos";
import { basesContingente, EVENTOS_CONTINGENTE, FUENTE_MATRIZ, nivelDe, resultadoContingente, sustentarContingente } from "./riesgos";

const contingente = (id: string): EventoValorado => ({ id, tratamiento: "contingente", probabilidad: 2, impacto: 2, razon: "Podría pasar." });

/** Todos los eventos sin aplicar, salvo los que se pasan. */
const matriz = (eventos: EventoValorado[], costos: MatrizContingente["costos"]): MatrizContingente => ({
  eventos: EVENTOS_CONTINGENTE.map(({ id }) => eventos.find((e) => e.id === id) ?? { id, tratamiento: "no_aplica", probabilidad: null, impacto: null, razon: "" }),
  costos,
});

const trmEInterventoria = matriz(
  [contingente("trm"), contingente("prolongacion")],
  [
    { familia: "vigencia", sumandos: [{ base: "partida:p1", cantidad: 0.05, supuesto: "La TRM sube" }] },
    { familia: "equipos", sumandos: [{ base: "mes:interventoria", cantidad: 0.25, supuesto: "Una semana más" }] },
  ],
);
const conMatriz = (riesgos: MatrizContingente, datos: Partial<Presupuesto> = {}): Presupuesto => ({ ...presupuestoCompleto, riesgos, ...datos });

describe("resultadoContingente", () => {
  it("calcula cada familia con las cifras del presupuesto y divide entre el presupuesto sin contingente", () => {
    const presupuesto = conMatriz(trmEInterventoria);
    const calculado = calcularPresupuesto({ ...presupuesto, porcentajeContingente: 0 });
    // 40 portátiles a 2.000.000 más IVA son 95.200.000.
    const trm = 4_760_000;
    const mes = Math.round((calculado.interventoria!.total / 10) * 0.25);
    const r = resultadoContingente(presupuesto)!;
    expect(r.faltantes).toEqual([]);
    expect(r.familias.map((f) => f.valor)).toEqual([trm, mes]);
    expect(r.total).toBe(trm + mes);
    expect(r.sinContingente).toBe(Math.round(calculado.total));
    expect(r.porcentaje).toBeCloseTo((trm + mes) / calculado.total, 6);
    expect(r.familias[0].detalle).toMatch(/^La TRM sube\. 5\s%/);
  });

  it("no da un total si falta valorar un evento, el costo de una familia o una cifra del presupuesto", () => {
    const sinEvento = { ...trmEInterventoria, eventos: trmEInterventoria.eventos.slice(1) };
    const sinCosto = { ...trmEInterventoria, costos: trmEInterventoria.costos.slice(1) };
    expect(resultadoContingente(conMatriz(sinEvento))!.total).toBeNull();
    expect(resultadoContingente(conMatriz(sinCosto))!.total).toBeNull();
    const sinPrecio = [{ ...presupuestoCompleto.componentes[0], partidas: [partida({ valorUnitario: null })] }, presupuestoCompleto.componentes[1]];
    const r = resultadoContingente(conMatriz(trmEInterventoria, { componentes: sinPrecio }))!;
    expect([r.total, r.sinContingente, r.sobreDirectos]).toEqual([null, null, null]);
  });

  it("con todo cubierto o sin aplicar da cero, y sin matriz no hay resultado", () => {
    expect(resultadoContingente(conMatriz(matriz([], [])))!.total).toBe(0);
    expect(resultadoContingente(presupuestoCompleto)).toBeNull();
  });

  it("el nivel es el de la hoja", () => {
    expect([nivelDe(1, 2), nivelDe(1, 3), nivelDe(2, 2), nivelDe(2, 3), nivelDe(3, 3)]).toEqual(["BAJO", "MEDIO", "MEDIO", "ALTO", "ALTO"]);
  });
});

describe("sustentarContingente", () => {
  const datosAlertas = (presupuesto: Presupuesto) => ({ presupuesto, cronograma: cronogramaCompleto, opcion: "fiducia" as const, fase: "prefactibilidad" as const, tipologia: null, costoEstimado: null });
  const codigos = (p: Presupuesto) => alertasPresupuesto(datosAlertas(p)).map((a) => a.codigo);

  it("el contingente en pesos es la suma de la matriz", () => {
    const p = sustentarContingente(conMatriz(trmEInterventoria));
    expect(calcularPresupuesto(p).contingente).toBeCloseTo(resultadoContingente(p)!.total!, 2);
    expect(p.fuenteContingente).toMatchObject({ origen: "calculado", referencia: FUENTE_MATRIZ });
    expect(codigos(p)).not.toContain("contingente_sin_sustento");
  });

  it("no pasa del tope del 10 % y lo avisa", () => {
    const alta = matriz([contingente("trm")], [{ familia: "vigencia", sumandos: [{ base: "partida:p1", cantidad: 0.5, supuesto: "Sube" }] }]);
    const p = sustentarContingente(conMatriz(alta));
    expect(p.porcentajeContingente).toBe(0.1);
    expect(codigos(p)).toContain("contingente_sin_sustento");
  });

  it("no toca el que fijó el equipo, pero avisa que no cuadra", () => {
    const p = conMatriz(trmEInterventoria, { porcentajeContingente: 0.02, fuenteContingente: { origen: "equipo", referencia: null, fecha: null } });
    expect(sustentarContingente(p)).toBe(p);
    expect(codigos(p)).toContain("contingente_sin_sustento");
  });

  it("al cambiar un precio, el contingente se vuelve a calcular", () => {
    const antes = sustentarContingente(conMatriz(trmEInterventoria));
    const fuente = { origen: "equipo" as const, referencia: null, fecha: null };
    const despues = aplicarEdicion(antes, { campo: "partida_precio", partidaId: "p1", valor: 4_000_000 }, fuente)!;
    expect(resultadoContingente(despues)!.familias[0].valor).toBe(9_520_000);
    expect(calcularPresupuesto(despues).contingente).toBeCloseTo(resultadoContingente(despues)!.total!, 2);
    // El que escribe el equipo se queda como lo escribió.
    expect(aplicarEdicion(antes, { campo: "contingente", valor: 0.03 }, fuente)!.porcentajeContingente).toBe(0.03);
  });
});

describe("matrizDePropuesta", () => {
  const bases = basesContingente(presupuestoCompleto);
  const codigo = (clave: string) => `B${bases.findIndex((b) => b.clave === clave) + 1}`;
  const delExpediente = (ref: string | null) => ref === "Estudio.pdf";
  const evento = (e: Partial<PropuestaRiesgos["eventos"][number]>): PropuestaRiesgos["eventos"][number] => ({
    evento: "trm", tratamiento: "contingente", probabilidad: "media", impacto: "alta", razon: "equipos importados", accion: "Fijar el precio", responsable: "la gerencia", ...e,
  });
  const convertir = (eventos: PropuestaRiesgos["eventos"], costos: PropuestaRiesgos["costos"]) => matrizDePropuesta({ eventos, costos, observaciones: [] }, { bases, delExpediente });

  it("resuelve el código de la cifra aunque llegue con corchetes y corrige un porcentaje escrito entero", () => {
    const m = convertir([evento({})], [{ familia: "vigencia", sumandos: [{ base: `[${codigo("partida:p1")}]`, cantidad: 8, supuesto: "Sube", referencia: null }] }]);
    expect(m.costos).toEqual([{ familia: "vigencia", sumandos: [{ base: "partida:p1", cantidad: 0.08, supuesto: "Sube." }] }]);
    expect(m.eventos[0]).toEqual({ id: "trm", tratamiento: "contingente", probabilidad: 2, impacto: 3, razon: "Equipos importados. Fijar el precio. Responsable: la gerencia." });
  });

  it("toma el código de la referencia si en la base vino el nombre de la cifra", () => {
    const sumando = { base: "mes de gerencia", cantidad: 2, supuesto: "dos meses más", referencia: codigo("mes:gerencia") };
    const m = convertir([evento({ evento: "prolongacion" })], [{ familia: "equipos", sumandos: [sumando] }]);
    expect(m.costos[0].sumandos).toEqual([{ base: "mes:gerencia", cantidad: 2, supuesto: "Dos meses más." }]);
  });

  it("reconoce la cifra por su nombre exacto, pero no adivina uno parecido", () => {
    const con = (base: string) => convertir([evento({ evento: "prolongacion" })], [{ familia: "equipos", sumandos: [{ base, cantidad: 2, supuesto: "Dos meses", referencia: "" }] }]).costos[0].sumandos;
    expect(con("mes de interventoria")).toEqual([{ base: "mes:interventoria", cantidad: 2, supuesto: "Dos meses." }]);
    expect(con("meses del equipo")).toEqual([]);
  });

  it("rechaza una familia a contingente sin su costo", () => {
    const eventos = EVENTOS_CONTINGENTE.map(({ id }) => evento(id === "trm" ? {} : { evento: id, tratamiento: "no_aplica" }));
    const sumandos = [{ base: "B1", cantidad: 0.1, supuesto: "x", referencia: null }];
    const vale = (costos: PropuestaRiesgos["costos"]) => propuestaRiesgosSchema.safeParse({ eventos, costos, observaciones: [] }).success;
    expect([vale([]), vale([{ familia: "vigencia", sumandos: [] }]), vale([{ familia: "vigencia", sumandos }])]).toEqual([false, false, true]);
  });

  it("deja la familia por estimar si un sumando no sirve: cifra inexistente, meses de más o monto sin documento", () => {
    const sumandos = [
      { base: "B99", cantidad: 0.1, supuesto: "x", referencia: null },
      { base: codigo("mes:gerencia"), cantidad: 40, supuesto: "x", referencia: null },
      { base: "MONTO", cantidad: 5_000_000, supuesto: "x", referencia: "de memoria" },
      // Un mes de gerencia no va en cambio de vigencia, ni todo el valor de una partida en ninguna.
      { base: codigo("mes:gerencia"), cantidad: 1, supuesto: "x", referencia: null },
      { base: codigo("partida:p1"), cantidad: 1, supuesto: "x", referencia: null },
    ];
    for (const s of sumandos) expect(convertir([evento({})], [{ familia: "vigencia", sumandos: [s] }]).costos[0].sumandos).toEqual([]);
    const conDocumento = { base: "MONTO", cantidad: 5_000_000, supuesto: "Un plan", referencia: "Estudio.pdf" };
    expect(convertir([evento({})], [{ familia: "vigencia", sumandos: [conDocumento] }]).costos[0].sumandos).toHaveLength(1);
  });

  it("los ajustes de diseños no van a contingente y una familia sin eventos no lleva costo", () => {
    const m = convertir([evento({ evento: "ajuste_disenos" }), evento({ tratamiento: "no_aplica" })], [{ familia: "vigencia", sumandos: [{ base: "B1", cantidad: 0.1, supuesto: "x", referencia: null }] }]);
    expect(m.eventos).toEqual([{ id: "trm", tratamiento: "no_aplica", probabilidad: null, impacto: null, razon: "" }]);
    expect(m.costos).toEqual([]);
  });

  it("no acepta una respuesta sin los 18 eventos", () => {
    expect(propuestaRiesgosSchema.safeParse({ eventos: [], costos: [], observaciones: [] }).success).toBe(false);
  });

  it("avisa si estimó el costo de una familia y dio sus eventos por cubiertos", () => {
    const eventos = [evento({ evento: "prolongacion", tratamiento: "cubierto" })];
    const costos: PropuestaRiesgos["costos"] = [{ familia: "equipos", sumandos: [{ base: codigo("mes:gerencia"), cantidad: 3, supuesto: "x", referencia: null }] }];
    const observaciones = observacionesDeRiesgos({ eventos, costos, observaciones: ["a", "b", "c", "d"] }, convertir(eventos, costos));
    expect(observaciones).toHaveLength(4);
    expect(observaciones[0]).toMatch(/Gerencia e interventoría.*No se sumó/);
  });
});
