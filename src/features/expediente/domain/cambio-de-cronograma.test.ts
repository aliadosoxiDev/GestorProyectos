import { describe, expect, it } from "vitest";
import { cronograma, hojaDeTexto } from "../../../../test/fixtures/cronograma";
import { describirCronograma, cronogramasDe, planearCambio, type CambioDeCronograma } from "./cambio-de-cronograma";

/** Julio de 2026 a noviembre de 2027. La gerencia son 14 meses desde el 1 de agosto. */
const actividades = [
  { codigo: "1.1", actividad: "Contrato de fiducia", barra: [0, 2] },
  { codigo: "1.2", actividad: "Aprobación del cronograma", barra: [4, 5] },
  { codigo: "2.1", actividad: "Contratación de la gerencia", barra: [1, 3] },
  { codigo: "2.3", actividad: "Ejecución de la gerencia (plazo: 14 meses)", barra: [4, 59] },
  { codigo: "2.4", actividad: "Liquidación de la gerencia (1 mes)", barra: [60, 63] },
  { codigo: "3.1", actividad: "Requisitos (máximo 15 días hábiles desde la fiducia)", barra: [4, 5] },
] as const;
const hoja = (opciones = {}) => cronograma("CRONOGRAMA", { ano: 2026, mes: 6 }, actividades.map((a) => ({ ...a, barra: [...a.barra] as [number, number] })), opciones);
const hoy = new Date("2026-12-31T17:00:00Z");
const pedido: CambioDeCronograma = {
  actividades: [{ actividad: "1.1", inicio: "2026-05-31", fin: "2026-05-31" }, { actividad: "2.1", inicio: "2026-12-14", fin: "2026-12-14" }, { actividad: "2.3", inicio: "2026-12-14" }],
  correrDemasCon: { actividad: "2.3", cuales: "todas" },
  plazos: [{ actividad: "3.1", diasHabiles: 15, desde: "2026-05-31" }],
};
const plan = (cambio: Partial<CambioDeCronograma> = {}, hojas = [hojaDeTexto("PORTADA", ["Título", "Fecha"]), hoja()]) => {
  const r = planearCambio(hojas, { ...pedido, ...cambio }, hoy);
  if ("error" in r) throw new Error(r.error);
  return r;
};
const fechaDe = (r: ReturnType<typeof plan>, codigo: string) => r.fechas.find((f) => f.startsWith(`«${codigo} `))!.replace(/^.*»: /, "").replace(/, antes.*/, "");

describe("planearCambio", () => {
  it("corre las demás lo mismo que la gerencia y conserva las duraciones", () => {
    const r = plan();
    expect(fechaDe(r, "2.3")).toBe("2026-12-14 a 2028-02-13");
    expect(fechaDe(r, "2.4")).toBe("2028-02-14 a 2028-03-13");
    expect(fechaDe(r, "3.1")).toBe("2026-12-14 a 2026-12-27");
    expect(r.instrucciones.meses[0]).toEqual({ fila: 1, columna: 6, ano: 2026, mes: 11 });
    // Noviembre de 2026 a marzo de 2028 son los mismos 17 meses: no hay que agregar.
    expect(r.instrucciones.agregar).toBeNull();
  });

  it("pinta las casillas que tocan las fechas, desde la semana 2 de diciembre hasta la 2 de febrero", () => {
    const gerencia = plan().instrucciones.filas.find((f) => f.fila === 7)!;
    expect(gerencia.barras[0].columnas).toEqual(Array.from({ length: 57 }, (_, i) => 6 + 5 + i));
    expect(gerencia.barras[0].modelo).toEqual({ fila: 7, columna: 10, marca: false });
    expect(gerencia.vacia).toBe(6);
  });

  it("deja sin barra lo anterior al calendario y dice qué fechas ya pasaron sin que el equipo las diera", () => {
    const r = plan();
    expect(r.antesDelCalendario).toEqual(["«1.1 Contrato de fiducia»"]);
    expect(r.instrucciones.filas.find((f) => f.fila === 4)!.barras).toEqual([]);
    expect(r.yaPasaron).toEqual([expect.stringContaining("«1.2"), expect.stringContaining("«3.1")]);
  });

  it("separa las fechas que puso Hugo de las del equipo, y no cuenta las que daban lo mismo", () => {
    const r = plan({ ajustes: [{ actividad: "1.2", inicio: "2026-12-15", fin: "2026-12-28", motivo: "Va después de la firma." }, { actividad: "2.4", inicio: "2028-02-14", fin: "2028-03-13", motivo: "Sigue a la ejecución." }] });
    expect(r.ajustadas).toEqual([expect.stringMatching(/^«1\.2 .*2026-12-15 a 2026-12-28\. Al correrse daba 2026-12-14 a 2026-12-27\. Va después de la firma\.$/)]);
    expect(r.yaPasaron.join()).toContain("«1.2");
  });

  it("si una actividad viene de las dos formas, vale la fecha del equipo", () => {
    const r = plan({ ajustes: [{ actividad: "2.1", inicio: "2026-12-20", fin: "2026-12-20", motivo: "No debe contar." }] });
    expect(fechaDe(r, "2.1")).toBe("2026-12-14 a 2026-12-14");
    expect(r.ajustadas).toEqual([]);
  });

  it("cuenta los días hábiles con los festivos", () => {
    expect(plan().plazos).toEqual([expect.stringMatching(/vencen el 23 de junio de 2026\. Ya venció\. Su barra termina después/)]);
  });

  it("agrega meses al final si el calendario tiene que empezar donde estaba", () => {
    const r = plan({ primerMes: "2026-07" });
    expect(r.instrucciones.agregar).toEqual({ desde: 70, hasta: 73, meses: [{ ano: 2027, mes: 12 }, { ano: 2028, mes: 1 }, { ano: 2028, mes: 2 }, { ano: 2028, mes: 3 }] });
    expect(r.instrucciones.columnas).toHaveLength(21 * 4);
  });

  it("empieza antes si una fecha dada cabía en el calendario original", () => {
    const r = plan({ actividades: [{ actividad: "1.1", inicio: "2026-07-20", fin: "2026-07-20" }, { actividad: "2.3", inicio: "2026-12-14" }] });
    expect(r.instrucciones.meses[0]).toMatchObject({ ano: 2026, mes: 7 });
    expect(r.antesDelCalendario).toEqual([]);
  });

  it("sin arrastre, las demás se quedan donde estaban", () => {
    const r = plan({ actividades: [{ actividad: "2.4", fin: "2027-11-30" }], correrDemasCon: undefined });
    expect(fechaDe(r, "2.3")).toBe("2026-08-01 a 2027-09-30");
    expect(fechaDe(r, "2.4")).toBe("2027-11-01 a 2027-11-30");
  });

  it("no corre las que deben quedar igual", () => {
    expect(fechaDe(plan({ dejarIgual: ["1.2"], primerMes: "2026-07" }), "1.2")).toBe("2026-08-01 a 2026-08-14");
  });

  it("un informe mensual de una casilla sigue siendo de una", () => {
    const mensual = cronograma("CRONOGRAMA", { ano: 2026, mes: 6 }, [{ codigo: "2.3", actividad: "Gerencia", barra: [4, 20] }, { codigo: "5.2", actividad: "Informes", barra: [7, 7] }]);
    const informes = plan({ actividades: [{ actividad: "2.3", inicio: "2026-12-14" }], plazos: [] }, [mensual]).instrucciones.filas.at(-1)!;
    expect(informes.barras[0].columnas).toHaveLength(1);
  });

  it("no corre el resumen ni las notas que van debajo de las actividades", () => {
    const h = hoja();
    const debajo = cronograma("x", { ano: 2026, mes: 6 }, [{ codigo: "RESUMEN DE PLAZOS", actividad: "", barra: [0, 14] }, { codigo: "NOTA 1: el horizonte es de 15 meses", actividad: "", barra: null }]).filas.slice(3);
    const conResumen = { ...h, filas: [...h.filas, ...debajo] };
    expect(plan({}, [conResumen]).instrucciones.filas).toHaveLength(6);
    expect(describirCronograma(cronogramasDe([conResumen])[0]).otrosTextos).toEqual(expect.arrayContaining([expect.stringContaining("RESUMEN DE PLAZOS"), expect.stringContaining("NOTA 1")]));
  });

  it("no corre lo demás con la firma si la ejecución, que es más larga, se corre distinto", () => {
    const conFirma = (fin?: string) => planearCambio([hoja()], { ...pedido, actividades: [{ actividad: "2.1", inicio: "2026-12-14", fin }, { actividad: "2.3", inicio: "2026-12-14" }], correrDemasCon: { actividad: "2.1", cuales: "todas" } }, hoy);
    // De un solo día o con las tres semanas que tenía: pasó de las dos formas.
    expect(conFirma("2026-12-14")).toMatchObject({ error: expect.stringMatching(/«2\.1 .*«2\.3 .*Pon esa en correrDemasCon/) });
    expect(conFirma()).toMatchObject({ error: expect.stringContaining("no se corren lo mismo") });
  });

  it("si insiste, lo demás va con esa, contado desde su final", () => {
    expect(fechaDe(plan({ correrDemasCon: { actividad: "2.1", cuales: "todas" }, arrastreConfirmado: true }), "2.4")).toBe("2028-02-15 a 2028-03-14");
  });

  it("si es la única con fecha, lo demás se corre lo que se corrió su final", () => {
    // Terminaba el 31 de julio y ahora el 14 de diciembre: la gerencia, que seguía el 1 de agosto, arranca al otro día.
    const r = plan({ actividades: [{ actividad: "2.1", inicio: "2026-12-14", fin: "2026-12-14" }], correrDemasCon: { actividad: "2.1", cuales: "todas" }, plazos: [] });
    expect(fechaDe(r, "2.3")).toBe("2026-12-15 a 2028-02-14");
  });

  it("no corta una barra: el calendario empieza donde cabe, y si se pidió otro mes dice a cuáles cortaría", () => {
    const conPrevia = cronograma("CRONOGRAMA", { ano: 2026, mes: 6 }, [{ codigo: "1.4", actividad: "Presentación", barra: [2, 3] }, { codigo: "2.3", actividad: "Ejecución", barra: [4, 30] }]);
    const con = (c: Partial<CambioDeCronograma> = {}) => plan({ actividades: [{ actividad: "2.3", inicio: "2026-12-14" }], plazos: [], ...c }, [conPrevia]);
    // Va del 28 de noviembre al 13 de diciembre: desde diciembre salía con dos casillas, las mismas de antes, y no se notaba.
    expect(con({ primerMes: "2026-12" }).cortadas).toEqual([expect.stringMatching(/^«1\.4 .*28 de noviembre de 2026 al 13 de diciembre/)]);
    expect(con().cortadas).toEqual([]);
    expect(con().instrucciones.meses[0]).toMatchObject({ ano: 2026, mes: 11 });
    // Una fecha del equipo que empieza antes del primer mes y termina dentro también cabe.
    expect(plan({ actividades: [{ actividad: "1.1", inicio: "2026-06-20", fin: "2026-07-10" }], correrDemasCon: undefined }).instrucciones.meses[0]).toMatchObject({ ano: 2026, mes: 6 });
  });

  it("con las que siguen, deja quietas las que iban antes y lo dice", () => {
    const r = plan({ actividades: [{ actividad: "2.3", inicio: "2026-10-01" }], correrDemasCon: { actividad: "2.3", cuales: "las que siguen" }, plazos: [] });
    expect(fechaDe(r, "2.1")).toBe("2026-07-08 a 2026-07-31");
    expect(fechaDe(r, "1.2")).toBe("2026-10-01 a 2026-10-14");
    expect(fechaDe(r, "2.4")).toBe("2027-12-01 a 2027-12-31");
    expect(r.seQuedaron).toEqual([expect.stringContaining("«1.1"), expect.stringContaining("«2.1")]);
    expect(r.instrucciones.meses[0]).toMatchObject({ ano: 2026, mes: 7 });
    expect(plan().seQuedaron).toEqual([]);
  });

  it("si solo se alarga, corre lo que terminaba con ella o después, y no lo que arrancó con ella", () => {
    const obra = cronograma("CRONOGRAMA", { ano: 2026, mes: 6 }, [
      { codigo: "1.1", actividad: "Obra", barra: [0, 15] },
      { codigo: "1.2", actividad: "Señalización", barra: [0, 15] },
      { codigo: "1.3", actividad: "Descapote", barra: [2, 5] },
      { codigo: "1.4", actividad: "Siembra", barra: [12, 15] },
      { codigo: "1.5", actividad: "Recibo", barra: [16, 17] },
    ]);
    const r = plan({ actividades: [{ actividad: "1.1", fin: "2026-12-31", inicio: "2026-07-01" }], correrDemasCon: { actividad: "1.1", cuales: "las que siguen" }, plazos: [] }, [obra]);
    expect(r.seQuedaron).toEqual(["«1.2 Señalización»", "«1.3 Descapote»"]);
    expect(fechaDe(r, "1.4")).toBe("2026-12-01 a 2026-12-31");
    expect(fechaDe(r, "1.5")).toBe("2027-01-01 a 2027-01-14");
  });

  it("corre un cronograma marcado con X, aunque tenga más color que barras", () => {
    const conX = cronograma("CRONOGRAMA", { ano: 2027, mes: 0 }, [{ codigo: "1.1", actividad: "Contratación", barra: [0, 3] }, { codigo: "1.2", actividad: "Cocina", barra: [4, 9] }], { meses: 4, marca: "X", fondo: "F2F2F2" });
    const r = plan({ actividades: [{ actividad: "1.1", inicio: "2027-03-01" }], correrDemasCon: { actividad: "1.1", cuales: "todas" }, plazos: [] }, [conX]);
    expect(fechaDe(r, "1.2")).toBe("2027-04-01 a 2027-05-14");
    // El color no se toca y las X salen de donde estaban.
    expect(r.instrucciones.filas[0]).toMatchObject({ vacia: null, marcadas: [6, 7, 8, 9], barras: [{ columnas: [6, 7, 8, 9], modelo: { marca: true } }] });
  });

  it("una X sobre el color se mueve con la barra, y otro texto dentro del calendario se avisa", () => {
    const h = hoja();
    const conTexto = (texto: string) => ({ ...h, filas: h.filas.map((f, i) => (i === 6 ? f.map((c) => (c.color ? { ...c, texto } : c)) : f)) });
    expect(plan({}, [conTexto("x")]).instrucciones.filas[3]).toMatchObject({ vacia: 6, barras: [{ modelo: { marca: true } }] });
    expect(plan({}, [conTexto("x")]).textosQuietos).toEqual([]);
    expect(plan({}, [conTexto("Fase 1")]).textosQuietos).toEqual([expect.stringMatching(/^«2\.3 .*«Fase 1».* y 53 más$/)]);
  });

  it("con una columna por mes no pinta el que solo se toca unos días, salvo que el equipo haya dado ese fin", () => {
    const porMes = cronograma("CRONOGRAMA", { ano: 2027, mes: 0 }, [{ codigo: "2.1", actividad: "Obra (6 meses)", barra: [2, 7] }, { codigo: "3.1", actividad: "Liquidación", barra: [9, 10] }], { meses: 12, porMes: 1 });
    const con = (inicio: string, fin?: string) => plan({ actividades: [{ actividad: "2.1", inicio, fin }], correrDemasCon: { actividad: "2.1", cuales: "las que siguen" }, plazos: [], primerMes: "2027-01" }, [porMes]);
    // Del 3 de mayo al 2 de noviembre: de mayo a octubre.
    const r = con("2027-05-03");
    expect(r.instrucciones.filas[0].barras[0].columnas).toEqual([10, 11, 12, 13, 14, 15]);
    expect(r.finSinPintar).toEqual([expect.stringContaining("2 de noviembre de 2027"), expect.stringContaining("2 de febrero de 2028")]);
    expect(r.instrucciones.agregar?.meses).toEqual([{ ano: 2028, mes: 1 }]);
    expect(con("2027-05-15").instrucciones.filas[0].barras[0].columnas).toHaveLength(7);
    expect(con("2027-05-03", "2027-11-02").instrucciones.filas[0].barras[0].columnas).toHaveLength(7);
  });

  it("dice qué no puede en vez de adivinar", () => {
    const error = (c: Partial<CambioDeCronograma>, hojas = [hoja()]) => (planearCambio(hojas, { ...pedido, ...c }, hoy) as { error: string }).error;
    expect(error({ actividades: [{ actividad: "9.9", inicio: "2026-12-14" }] })).toContain("«9.9»");
    expect(error({ hoja: "OTRA" })).toContain("«CRONOGRAMA»");
    expect(error({ actividades: [{ actividad: "2.3", inicio: "2026-12-14", fin: "2026-12-01" }] })).toContain("termina antes");
    expect(error({}, [hojaDeTexto("A", ["x", "y"])])).toContain("ejecutarCodigo");
  });
});

it("describe cada actividad con su celda y sus fechas", () => {
  const d = describirCronograma(cronogramasDe([hoja()])[0]);
  expect(d.calendario).toBe("de 2026-07 a 2027-11, en 17 meses y 68 casillas");
  expect(d.actividades[3]).toBe("A7: 2.3 | B7: Ejecución de la gerencia (plazo: 14 meses) | C7: Gerencia | barra: 2026-08-01 a 2027-09-30");
  expect(d.otrosTextos).toContain("B3: PREPARACIÓN");
});
