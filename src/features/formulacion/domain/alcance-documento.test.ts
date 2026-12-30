import { describe, expect, it } from "vitest";
import type { BloqueDocumento, DocumentoTecnico } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { cifrasAnteriores, recordatorioAlcance, revisarAlcanceDocumento, textoAlcanceFormulacion } from "./alcance-documento";

const alcance: AlcanceConfirmado = {
  texto: "",
  sedes: 161,
  componentes: [
    { nombre: "Escritorio", activos: 34, cantidad: 1517, sinCantidad: 0, porConfirmar: 0 },
    { nombre: "Conectividad", activos: 90, cantidad: 90, sinCantidad: 0, porConfirmar: 3 },
  ],
  municipios: ["Apía", "Belén de Umbría"],
  municipiosQueSalieron: ["Balboa", "Belén"], sedesQueSalieron: [],
};
const parrafo = (texto: string): BloqueDocumento => ({ tipo: "parrafo", texto });
const tabla = (...filas: string[][]): BloqueDocumento => ({ tipo: "tabla", titulo: "Sedes", columnas: ["Municipio", "Sedes"], filas, fuente: "Elaboración propia" });
const documento = (capitulos: [string, BloqueDocumento[]][], nombreCorto = "Dotación TIC"): DocumentoTecnico => ({
  nombreCorto,
  duracionMeses: 12,
  arbolProblemas: null,
  arbolObjetivos: null,
  vacios: [],
  capitulos: capitulos.map(([id, bloques]) => ({ id, bloques, apartados: [] })),
});
const TOTALES = parrafo("Son 161 sedes y 1.517 equipos.");

describe("revisarAlcanceDocumento", () => {
  it("no observa un documento con los totales, aunque la prosa cuente qué salió", () => {
    expect(revisarAlcanceDocumento(documento([["alternativa", [TOTALES]], ["diagnostico", [parrafo("Balboa salió porque ya estaba dotado."), tabla(["Apía", "20"])]]]), alcance)).toEqual([]);
    expect(revisarAlcanceDocumento(documento([]), null)).toEqual([]);
  });

  it("dice qué totales confirmados faltan, sin exigir los que están por confirmar ni confundirlos con otra cifra", () => {
    const [falta, ...mas] = revisarAlcanceDocumento(documento([["alternativa", [parrafo("Son 11.517 estudiantes, 1.517,5 metros y 161 sedes.")]]]), alcance);
    expect(mas).toEqual([]);
    expect(falta).toMatchObject({ capitulo: "alternativa", severidad: "media" });
    expect(falta.detalle).toContain("1517 de Escritorio.");
  });

  it("observa los municipios que salieron en los objetivos y con fila en una tabla, cada uno en su capítulo", () => {
    const obs = revisarAlcanceDocumento(documento([["alternativa", [TOTALES]], ["objetivos", [parrafo("Dotar las sedes de Apía, BALBOA y Belén de Umbría.")]], ["poblacion", [tabla(["Balboa", "15"], ["Belén de Umbría", "9"])]]]), alcance);
    expect(obs.map((o) => [o.capitulo, /: (.+)\.$/.exec(o.detalle)?.[1]])).toEqual([["objetivos", "Balboa"], ["poblacion", "Balboa"]]);
  });
});

const modelo = (objetivo: string, { descripcion = "", tipo = "con_fuente", alineacion = "" } = {}) =>
  ({ preparacion: { alternativas: [] }, identificacion: { poblacion: { descripcion, objetivo: { valor: 30216, respaldo: { tipo } } }, alineacion: [{ programa: alineacion }], problema: { enunciado: "Las 306 sedes no tienen internet" }, causas: [], efectos: [], objetivoGeneral: "", objetivosEspecificos: [{ id: "o1", texto: objetivo, causaIds: [] }] } }) as unknown as ModeloMga;

describe("cifrasAnteriores", () => {
  const proyecto = { nombre: "Dotación TIC", descripcion: "306 sedes de los 12 municipios, con 139 sedes rurales y 2.300 equipos. Son 1.306 sedes, 306 sedes." };

  it("toma las coberturas mayores que la de hoy, sin repetir ni tomar las parciales", () => {
    expect(cifrasAnteriores({ proyecto, idea: null, modelo: null }, alcance)).toEqual([
      { cifra: 306, de: "sedes" },
      { cifra: 12, de: "municipios" },
      { cifra: 1306, de: "sedes" },
    ]);
  });

  it("lee los textos del modelo que se copian al documento, y no marca nada si solo hay municipios confirmados", () => {
    expect(cifrasAnteriores({ proyecto: { nombre: "", descripcion: null }, idea: null, modelo: modelo("Dotar 200 sedes") }, alcance).map((c) => c.cifra)).toEqual([306, 200]);
    expect(cifrasAnteriores({ proyecto, idea: null, modelo: null }, { ...alcance, sedes: 0 }).map((c) => c.de)).toEqual(["municipios"]);
  });
});

describe("las coberturas viejas en el documento", () => {
  const anteriores = [{ cifra: 306, de: "sedes" as const }, { cifra: 12, de: "municipios" as const }];
  const revisar = (d: DocumentoTecnico, m: ModeloMga | null = null) => revisarAlcanceDocumento(d, alcance, { redactado: d, modelo: m, anteriores });

  it("las observa en cada capítulo que las escribe, para que se corrija ese grupo", () => {
    const obs = revisar(documento([["alternativa", [TOTALES]], ["justificacion", [parrafo("Las 306 sedes de los 12 municipios.")]], ["poblacion", [tabla(["Total", "306 sedes"])]], ["riesgos", [parrafo("De 589 sedes del departamento, 1.306 sedes y 161 sedes.")]]]));
    expect(obs.map((o) => [o.capitulo, o.origen])).toEqual([["justificacion", undefined], ["poblacion", undefined]]);
    expect(obs[0].detalle).toContain("306 sedes y 12 municipios");
  });

  it("las del modelo MGA se corrigen en el modelo, y las de los árboles del formulador en los objetivos", () => {
    const limpio = documento([["alternativa", [TOTALES]], ["objetivos", [parrafo("Dotar 161 sedes.")]]]);
    expect(revisar(limpio, modelo("Dotar 161 sedes"))).toMatchObject([{ capitulo: "objetivos", severidad: "alta", origen: "modelo" }]);
    const conArbol = { ...limpio, arbolObjetivos: { centro: "Mejorar", efectos: [], causas: [{ texto: "Conectar 306 sedes", hijos: [] }] } };
    expect(revisar(conArbol).map((o) => [o.capitulo, o.origen])).toEqual([["objetivos", undefined]]);
  });

  it("avisa si la población del modelo se contó sobre las sedes de antes, salvo que la confirmara una persona", () => {
    const limpio = documento([["alternativa", [TOTALES]]]);
    const deAntes = { descripcion: "30.216 estudiantes en 306 sedes" };
    const poblacion = (m: ModeloMga) => revisar(limpio, m).filter((o) => o.capitulo === "poblacion");
    expect(poblacion(modelo("", deAntes))).toMatchObject([{ severidad: "alta", origen: "modelo" }]);
    expect(poblacion(modelo("", deAntes))[0].detalle).toContain("(30.216) se contó sobre 306 sedes");
    expect(poblacion(modelo("", { ...deAntes, tipo: "confirmado" }))).toEqual([]);
    expect(poblacion(modelo("", { descripcion: "15.407 estudiantes en 161 sedes" }))).toEqual([]);
  });

  it("un plan que nombra todos los municipios del país no es una cobertura vieja", () => {
    expect(cifrasAnteriores({ proyecto: { nombre: "", descripcion: null }, idea: null, modelo: modelo("", { alineacion: "PND para 1.103 municipios" }) }, alcance).map((c) => c.cifra)).toEqual([306]);
  });

  it("se nombran junto a la tarea con lo que cubre hoy", () => {
    const texto = recordatorioAlcance(alcance, anteriores);
    expect(texto).toContain("161 sedes o activos en 2 municipios. Escritorio: 1.517 en 34 sedes o activos. Conectividad: por confirmar en 90");
    expect(texto).toContain("306 sedes, 12 municipios");
    expect(recordatorioAlcance(alcance, [])).not.toContain("anterior");
    expect(textoAlcanceFormulacion(alcance, anteriores)).toContain("306 sedes, 12 municipios");
  });
});
