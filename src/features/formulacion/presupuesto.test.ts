import { describe, expect, it } from "vitest";
import type { BloqueDocumento } from "@/db/schema";
import { cronogramaCompleto, partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { pesos } from "@/features/presupuesto/domain/pesos";
import { revisarFuentes } from "./domain/fuentes";
import { conDatosDeEstructuracion, FUENTE_ESTRUCTURACION, tablaCronograma, tablasPresupuesto } from "./presupuesto";
import type { SalidaGrupo } from "./schemas";

type Tabla = Extract<BloqueDocumento, { tipo: "tabla" }>;

const calculado = calcularPresupuesto(presupuestoCompleto);

describe("tablasPresupuesto", () => {
  it("pone los componentes y la estructura de costos con las cifras del cálculo", () => {
    const [componentes, estructura] = tablasPresupuesto(presupuestoCompleto) as Tabla[];
    expect(componentes.filas[0]).toEqual(["Dotación TIC", pesos(calculado.componentes[0].subtotal), expect.stringMatching(/ %$/)]);
    expect(componentes.filas.at(-1)).toEqual([
      "**Total costos directos**",
      `**${pesos(calculado.costosDirectos)}**`,
      expect.stringMatching(/^\*\*.+ %\*\*$/),
    ]);
    expect(estructura.filas.map((f) => f[0])).toEqual([
      "Costos directos",
      "Gerencia del proyecto",
      "Interventoría",
      "Pólizas",
      "Encargo fiduciario",
      "Rubro contingente (5 % de los costos directos)",
      "Gastos financieros (0,4 % del subtotal)",
      "**Valor total del proyecto**",
    ]);
    expect(estructura.filas.at(-1)![1]).toBe(`**${pesos(calculado.total)}**`);
    expect(estructura.filas.at(-1)![2]).toBe("**100 %**");
  });

  it("deja por confirmar lo que no tiene cifras y el total, que sin ellas no es cierto", () => {
    const incompleto = {
      ...presupuestoCompleto,
      componentes: [{ id: "c1", nombre: "Dotación TIC", partidas: [partida({ valorUnitario: null })] }, presupuestoCompleto.componentes[1]],
    };
    const [componentes, estructura] = tablasPresupuesto(incompleto) as Tabla[];
    expect(componentes.filas[0].slice(1)).toEqual(["Por confirmar", "Por confirmar"]);
    // El otro componente sí tiene valor, pero su participación depende del total.
    expect(componentes.filas[1][1]).toBe(pesos(15_000_000));
    expect(componentes.filas[1][2]).toBe("Por confirmar");
    expect(estructura.filas.at(-1)!.slice(1)).toEqual(["**Por confirmar**", "**Por confirmar**"]);
  });

  it("una gerencia sin costear queda por confirmar, aunque los ítems estén completos", () => {
    const gerencia = { ...presupuestoCompleto.gerencia!, factorMultiplicador: null };
    const [componentes, estructura] = tablasPresupuesto({ ...presupuestoCompleto, gerencia }) as Tabla[];
    expect(componentes.filas[0][1]).toBe(pesos(calculado.componentes[0].subtotal));
    expect(estructura.filas.find((f) => f[0] === "Gerencia del proyecto")).toEqual(["Gerencia del proyecto", "Por confirmar", "Por confirmar"]);
    expect(estructura.filas.at(-1)![1]).toBe("**Por confirmar**");
  });

  it("su fuente pasa la revisión de fuentes del documento", () => {
    const documento = {
      nombreCorto: "",
      duracionMeses: 10,
      arbolProblemas: null,
      arbolObjetivos: null,
      vacios: [],
      capitulos: [{ id: "presupuesto", bloques: [...tablasPresupuesto(presupuestoCompleto), tablaCronograma(cronogramaCompleto)!], apartados: [] }],
    };
    expect(revisarFuentes(documento, [])).toEqual([]);
  });
});

describe("tablaCronograma", () => {
  it("lista las actividades por etapa y cierra con la duración del proyecto", () => {
    const tabla = tablaCronograma(cronogramaCompleto) as Tabla;
    expect(tabla.filas.map((f) => f[1])).toEqual([
      "Contrato de fiducia",
      "Gerencia",
      "Interventoría",
      "Entrega de portátiles",
      "Talleres",
      "Liquidación",
      "**Duración del proyecto**",
    ]);
    expect(tabla.filas[0]).toEqual(["Preparación", "Contrato de fiducia", "Contribuyente", "Mes 0", "3 semanas"]);
    expect(tabla.filas[3].slice(3)).toEqual(["Mes 3 a 4", "2 meses"]);
    expect(tabla.filas.at(-1)).toEqual(["**Total**", "**Duración del proyecto**", "", "**Mes 0 a 9**", "**10 meses**"]);
    expect(tabla.fuente).toBe(FUENTE_ESTRUCTURACION);
    expect(tablaCronograma({ actividades: [] })).toBeNull();
  });
});

describe("conDatosDeEstructuracion", () => {
  const tablaDelModelo: BloqueDocumento = { tipo: "tabla", titulo: "Presupuesto", columnas: ["A", "B"], filas: [["x", "$ 1"]], fuente: "Elaboración propia" };
  const salida: SalidaGrupo = {
    capitulos: [
      {
        id: "presupuesto",
        bloques: [{ tipo: "parrafo", texto: "El proyecto cuesta lo que dice la tabla." }, tablaDelModelo],
        apartados: [{ nivel: 3, titulo: "Director", bloques: [{ tipo: "parrafo", texto: "Dirige." }, tablaDelModelo] }],
      },
      { id: "cronograma", bloques: [tablaDelModelo, { tipo: "parrafo", texto: "Dura diez meses." }], apartados: [] },
      { id: "riesgos", bloques: [tablaDelModelo], apartados: [] },
    ],
    vacios: ["Población por sede"],
  };
  const datos = { presupuesto: presupuestoCompleto, cronograma: cronogramaCompleto };

  it("cambia las tablas del modelo por las del código después del texto, y deja las de otros capítulos", () => {
    const [presupuesto, cronograma, riesgos] = conDatosDeEstructuracion(salida, datos).capitulos;
    expect(presupuesto.bloques.map((b) => (b.tipo === "tabla" ? b.titulo : b.tipo))).toEqual([
      "parrafo",
      "Costos directos por componente",
      "Estructura de costos del proyecto",
    ]);
    expect(presupuesto.apartados[0].bloques).toEqual([{ tipo: "parrafo", texto: "Dirige." }]);
    expect(cronograma.bloques.map((b) => (b.tipo === "tabla" ? b.titulo : b.tipo))).toEqual(["parrafo", "Cronograma del proyecto"]);
    expect(riesgos.bloques).toEqual([tablaDelModelo]);
  });

  it("fija la duración del cronograma solo en el planteamiento", () => {
    const planteamiento: SalidaGrupo = { capitulos: [], vacios: [], nombreCorto: "TIC", duracionMeses: 14 };
    expect(conDatosDeEstructuracion(planteamiento, datos).duracionMeses).toBe(10);
    expect("duracionMeses" in conDatosDeEstructuracion(salida, datos)).toBe(false);
  });

  it("declara como vacío los ítems sin precio o sin cantidad", () => {
    const incompleto = {
      ...presupuestoCompleto,
      componentes: [{ id: "c1", nombre: "Dotación TIC", partidas: [partida({ cantidad: null }), partida({ id: "p9", concepto: "Tableta", valorUnitario: null })] }],
    };
    expect(conDatosDeEstructuracion(salida, { ...datos, presupuesto: incompleto }).vacios).toEqual([
      "Población por sede",
      "Precio o cantidad de 2 ítems del presupuesto (Portátil, Tableta). Se completan en el paso de presupuesto de Estructuración.",
    ]);
    expect(conDatosDeEstructuracion(salida, datos).vacios).toEqual(["Población por sede"]);
  });

  it("con muchos ítems pendientes nombra los primeros y cuenta el resto", () => {
    const partidas = Array.from({ length: 8 }, (_, i) => partida({ id: `p${i}`, concepto: `Ítem ${i + 1}`, valorUnitario: null }));
    const [vacio] = conDatosDeEstructuracion({ ...salida, vacios: [] }, { ...datos, presupuesto: { ...presupuestoCompleto, componentes: [{ id: "c1", nombre: "A", partidas }] } }).vacios;
    expect(vacio).toContain("8 ítems del presupuesto (Ítem 1, Ítem 2, Ítem 3, Ítem 4, Ítem 5 y 3 otros)");
  });

  it("sin presupuesto armado deja lo que escribió el modelo", () => {
    expect(conDatosDeEstructuracion(salida, null)).toBe(salida);
  });
});
